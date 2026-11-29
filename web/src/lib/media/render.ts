import "server-only";
import fs from "node:fs/promises";
import path from "node:path";
import type { CutPlan } from "@/types/domain";
import { ffmpeg } from "./ffmpeg";
import { overlayFrame, stateKey, type OverlayState } from "./frames";

const EPSILON = 0.001;

type Interval = { start: number; end: number; state: OverlayState };

/** Flattens captions and overlays into stretches of time where the text on screen doesn't change. */
export function overlayTimeline(plan: CutPlan): Interval[] {
  const marks = new Set<number>([0, plan.duration]);
  const push = (time: number) => marks.add(Math.min(plan.duration, Math.max(0, Number(time.toFixed(3)))));
  for (const cue of plan.captions.cues) {
    push(cue.start);
    push(cue.end);
  }
  for (const overlay of plan.overlays) {
    push(overlay.start);
    push(overlay.end);
  }
  const times = [...marks].sort((a, b) => a - b);
  const intervals: Interval[] = [];
  for (let index = 0; index < times.length - 1; index += 1) {
    const start = times[index];
    const end = times[index + 1];
    if (end - start < EPSILON) continue;
    const at = (start + end) / 2;
    const state: OverlayState = {};
    for (const overlay of plan.overlays) {
      if (at >= overlay.start && at < overlay.end) {
        if (overlay.kind === "headline") state.headline = overlay.text;
        else state.opener = overlay.text;
      }
    }
    if (plan.captions.style !== "none") {
      const cue = plan.captions.cues.find((entry) => at >= entry.start && at < entry.end);
      if (cue) state.caption = { style: plan.captions.style, text: cue.text, activeWord: cue.activeWord };
    }
    const previous = intervals[intervals.length - 1];
    if (previous && stateKey(previous.state) === stateKey(state)) previous.end = end;
    else intervals.push({ start, end, state });
  }
  return intervals;
}

function even(value: number): number {
  return Math.max(2, Math.round(value / 2) * 2);
}

const f = (value: number) => value.toFixed(3);

/**
 * Renders a cut plan to an MP4 that meets Instagram's reel requirements:
 * H.264, 4:2:0, 30 fps, AAC at 48 kHz, with the moov atom at the front.
 */
export async function renderCutPlan(options: {
  plan: CutPlan;
  /** Where each asset's source file is on disk. */
  sources: Map<string, string>;
  output: string;
  workDir: string;
}): Promise<void> {
  const { plan, sources, output, workDir } = options;
  const { width, height, fps } = plan.canvas;
  const args: string[] = [];
  const filters: string[] = [];
  let inputs = 0;

  const sourceOf = (assetId: string): string => {
    const file = sources.get(assetId);
    if (!file) throw new Error(`The cut plan uses a clip that no longer exists (${assetId}).`);
    return file;
  };

  // Each segment is its own input with a fast, frame-accurate seek. One input
  // per clip with trim filters would make FFmpeg decode and buffer whole files.
  const videoLabels: string[] = [];
  plan.video.forEach((segment, index) => {
    const label = `v${index}`;
    if (segment.kind === "clip") {
      const length = segment.out - segment.in;
      args.push("-ss", f(segment.in), "-t", f(length + 0.2), "-i", sourceOf(segment.assetId));
      filters.push(
        `[${inputs}:v]fps=${fps},scale=${even(width * segment.zoom)}:${even(height * segment.zoom)}:force_original_aspect_ratio=increase,` +
          `crop=${width}:${height},setsar=1,format=yuv420p,trim=duration=${f(length)},setpts=PTS-STARTPTS[${label}]`,
      );
    } else {
      args.push("-ss", f(segment.at), "-t", "0.5", "-i", sourceOf(segment.assetId));
      filters.push(
        `[${inputs}:v]fps=${fps},scale=${width}:${height}:force_original_aspect_ratio=increase,crop=${width}:${height},` +
          `setsar=1,gblur=sigma=26,eq=brightness=-0.22:saturation=0.8,format=yuv420p,trim=end_frame=1,` +
          `tpad=stop_mode=clone:stop_duration=${f(segment.duration)},trim=duration=${f(segment.duration)},setpts=PTS-STARTPTS[${label}]`,
      );
    }
    inputs += 1;
    videoLabels.push(`[${label}]`);
  });
  filters.push(`${videoLabels.join("")}concat=n=${videoLabels.length}:v=1:a=0[vcat]`);

  const audioLabels: string[] = [];
  plan.audio.forEach((segment, index) => {
    const label = `a${index}`;
    if (segment.kind === "clip") {
      const length = segment.out - segment.in;
      args.push("-ss", f(segment.in), "-t", f(length + 0.2), "-i", sourceOf(segment.assetId));
      const fade = Math.min(0.012, length / 4);
      filters.push(
        `[${inputs}:a]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo,atrim=duration=${f(length)},asetpts=PTS-STARTPTS,` +
          `volume=${segment.gain.toFixed(2)},afade=t=in:d=${f(fade)},afade=t=out:st=${f(length - fade)}:d=${f(fade)}[${label}]`,
      );
      inputs += 1;
    } else {
      filters.push(`anullsrc=r=48000:cl=stereo,atrim=duration=${f(segment.duration)},asetpts=PTS-STARTPTS[${label}]`);
    }
    audioLabels.push(`[${label}]`);
  });
  if (audioLabels.length === 0) {
    filters.push(`anullsrc=r=48000:cl=stereo,atrim=duration=${f(plan.duration)}[acat]`);
  } else {
    filters.push(`${audioLabels.join("")}concat=n=${audioLabels.length}:v=0:a=1[acat]`);
  }
  // Even out loudness so every variant plays at the same level.
  filters.push("[acat]loudnorm=I=-14:TP=-1.5:LRA=11,aresample=48000[aout]");

  // The text layer: one PNG per distinct state, shown for as long as it lasts.
  const timeline = overlayTimeline(plan);
  const hasText = timeline.some((interval) => Object.keys(interval.state).length > 0);
  let videoOut = "[vcat]";
  if (hasText) {
    const files = new Map<string, string>();
    const lines = ["ffconcat version 1.0"];
    for (const interval of timeline) {
      const key = stateKey(interval.state);
      let file = files.get(key);
      if (!file) {
        file = path.join(workDir, `text-${files.size}.png`);
        await fs.writeFile(file, await overlayFrame(width, height, interval.state));
        files.set(key, file);
      }
      lines.push(`file '${file.replace(/'/g, "'\\''")}'`, `duration ${f(interval.end - interval.start)}`);
    }
    // The concat demuxer ignores the last duration unless the file is listed again.
    const last = files.get(stateKey(timeline[timeline.length - 1].state)) as string;
    lines.push(`file '${last.replace(/'/g, "'\\''")}'`);
    const listFile = path.join(workDir, "text.ffconcat");
    await fs.writeFile(listFile, `${lines.join("\n")}\n`);
    args.push("-f", "concat", "-safe", "0", "-i", listFile);
    filters.push(`[${inputs}:v]fps=${fps},format=rgba[text]`, "[vcat][text]overlay=0:0:format=auto:eof_action=pass[vout]");
    inputs += 1;
    videoOut = "[vout]";
  }

  const script = path.join(workDir, "graph.txt");
  await fs.writeFile(script, filters.join(";\n"));

  await ffmpeg(
    [
      ...args,
      "-filter_complex_script",
      script,
      "-map",
      videoOut,
      "-map",
      "[aout]",
      "-t",
      f(plan.duration),
      "-c:v",
      "libx264",
      "-preset",
      "veryfast",
      "-crf",
      "21",
      "-pix_fmt",
      "yuv420p",
      "-r",
      String(fps),
      "-g",
      String(fps * 2),
      "-flags",
      "+cgop",
      "-c:a",
      "aac",
      "-b:a",
      "128k",
      "-ar",
      "48000",
      "-ac",
      "2",
      "-movflags",
      "+faststart",
      output,
    ],
    { timeoutMs: 15 * 60_000 },
  );
}
