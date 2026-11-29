import "server-only";
import type { CutPlan, QaCheck } from "@/types/domain";
import { probe, volume } from "./ffmpeg";

/**
 * Automatic checks on a finished render: length, aspect ratio, caption sync
 * and audio levels. A failed check sends the variant back for one more render
 * before it is flagged for the creator.
 */
export async function checkRender(file: string, plan: CutPlan): Promise<QaCheck[]> {
  const checks: QaCheck[] = [];
  const info = await probe(file);

  checks.push({
    name: "streams",
    ok: info.hasVideo && info.hasAudio,
    detail: info.hasVideo && info.hasAudio ? "Video and audio present" : "The file is missing a video or audio stream",
  });

  const drift = Math.abs(info.duration - plan.duration);
  const lengthOk = drift <= 0.35 && info.duration >= 3 && info.duration <= 90;
  checks.push({
    name: "duration",
    ok: lengthOk,
    detail: lengthOk
      ? `${info.duration.toFixed(1)}s, as planned`
      : info.duration < 3
        ? `${info.duration.toFixed(1)}s is under Instagram's 3 second minimum`
        : `${info.duration.toFixed(1)}s, but the plan is ${plan.duration.toFixed(1)}s`,
  });

  const aspectOk = info.width === plan.canvas.width && info.height === plan.canvas.height;
  checks.push({
    name: "aspect",
    ok: aspectOk,
    detail: aspectOk ? `${info.width}x${info.height} (9:16)` : `${info.width}x${info.height}, expected 9:16`,
  });

  if (plan.captions.style === "none") {
    checks.push({ name: "captions", ok: true, detail: "No captions in this variant" });
  } else {
    const cues = plan.captions.cues;
    let inOrder = true;
    for (let index = 1; index < cues.length; index += 1) {
      if (cues[index].start < cues[index - 1].start - 0.01) inOrder = false;
    }
    const inside = cues.every((cue) => cue.start >= -0.01 && cue.end <= info.duration + 0.25 && cue.end > cue.start);
    const longest = cues.reduce((max, cue) => Math.max(max, cue.end - cue.start), 0);
    const ok = cues.length > 0 && inOrder && inside && longest <= 6;
    checks.push({
      name: "captions",
      ok,
      detail: ok
        ? `${cues.length} caption cues, all inside the video and in order`
        : cues.length === 0
          ? "Captions are on but there are no words to show"
          : "Caption timings fall outside the video or are out of order",
    });
  }

  if (!plan.audio.some((segment) => segment.kind === "clip")) {
    checks.push({
      name: "audio",
      ok: info.hasAudio,
      detail: "Silent on purpose. Instagram adds the track when it publishes the reel",
    });
    return checks;
  }
  const levels = info.hasAudio ? await volume(file) : null;
  const audioOk = Boolean(levels) && (levels?.mean ?? -99) >= -32 && (levels?.mean ?? 0) <= -8 && (levels?.max ?? 1) <= 0.5;
  checks.push({
    name: "audio",
    ok: audioOk,
    detail: levels
      ? audioOk
        ? `Average ${levels.mean.toFixed(1)} dB, peak ${levels.max.toFixed(1)} dB`
        : `Average ${levels.mean.toFixed(1)} dB, peak ${levels.max.toFixed(1)} dB is outside the usable range`
      : "No audio to measure",
  });

  return checks;
}
