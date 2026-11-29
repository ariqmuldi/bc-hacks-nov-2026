import {
  AXIS_LABELS,
  type AudioSegment,
  type CaptionCue,
  type CutPlan,
  type Script,
  type TextOverlay,
  type TranscriptWord,
  type VariantAxes,
  type VideoSegment,
} from "@/types/domain";
import { alignText } from "./align";
import { axisValueLabel, buildVariantMatrix, type AxisContext } from "./axes";

// Turns footage plus a script into one cut plan per variant. Everything here
// is plain data in and plain data out: no files, no database. The plans it
// produces only ever point at footage that exists, at times inside the clip.

export const CANVAS = { width: 1080, height: 1920, fps: 30 } as const;
const FRAME = 1 / CANVAS.fps;
const TIGHT_SECONDS = 19.5;

export class PlanError extends Error {}

export type PlannerClip = {
  assetId: string;
  kind: "a_roll" | "b_roll";
  duration: number;
  words: TranscriptWord[];
  /** The part of the script this clip is matched to: "hook:<id>", "beat:<id>" or "cta". */
  assignedPart: string | null;
  order: number;
};

/** Editorial calls an editor (Claude) can make. The assembler turns them into exact cuts. */
export type EditorDecisions = {
  /** Beats to keep in the tight cut, by id. */
  tightKeep?: string[];
  /** The B-roll clip to open on in the cold-open variant. */
  coldOpenAssetId?: string;
  /** One line per variant ordinal on what that variant tests. */
  notes?: Record<number, string>;
};

export type PlannerInput = {
  script: Script;
  clips: PlannerClip[];
  count: number;
  locked: Partial<VariantAxes>;
  trending: { audioId: string; title: string } | null;
  decisions?: EditorDecisions | null;
};

export type PlannedVariant = {
  ordinal: number;
  label: string;
  axes: VariantAxes;
  changedAxis: string | null;
  cutPlan: CutPlan;
};

export type SpokenPart = {
  key: string;
  text: string;
  assetId: string;
  clipDuration: number;
  words: TranscriptWord[];
  in: number;
  out: number;
  /** Cuts may not reach past these, so a neighbouring line is never clipped into this one. */
  minIn: number;
  maxOut: number;
};

export type ResolvedFootage = {
  parts: Map<string, SpokenPart>;
  /** The id used for the opening line. Usually a scripted hook. */
  hookIds: string[];
  beatIds: string[];
  brollByBeat: Map<string, PlannerClip[]>;
  brollPool: PlannerClip[];
  warnings: string[];
};

const round = (value: number) => Number(value.toFixed(3));
const snap = (seconds: number) => Math.max(FRAME, Math.round(seconds / FRAME) * FRAME);

function wholeClip(key: string, text: string, clip: PlannerClip): SpokenPart {
  const first = clip.words[0];
  const last = clip.words[clip.words.length - 1];
  return {
    key,
    text,
    assetId: clip.assetId,
    clipDuration: clip.duration,
    words: clip.words,
    in: first ? Math.max(0, first.s - 0.1) : Math.min(0.15, clip.duration * 0.1),
    out: last ? Math.min(clip.duration, last.e + 0.2) : Math.max(0.3, clip.duration - 0.15),
    minIn: 0,
    maxOut: clip.duration,
  };
}

/** Works out which stretch of which clip covers each line of the script. */
export function resolveFootage(script: Script, clips: PlannerClip[]): ResolvedFootage {
  const warnings: string[] = [];
  const speech = clips.filter((clip) => clip.kind === "a_roll").sort((a, b) => a.order - b.order);
  const brollPool = clips.filter((clip) => clip.kind === "b_roll").sort((a, b) => a.order - b.order);
  const parts = new Map<string, SpokenPart>();

  const lines = [
    ...script.hooks.map((hook) => ({ key: `hook:${hook.id}`, text: hook.text })),
    ...script.beats.map((beat) => ({ key: `beat:${beat.id}`, text: beat.text })),
    ...(script.cta.trim() ? [{ key: "cta", text: script.cta }] : []),
  ];

  for (const line of lines) {
    let best: { clip: PlannerClip; start: number; end: number; score: number } | null = null;
    for (const clip of speech) {
      const found = alignText(line.text, clip.words);
      if (!found) continue;
      // A clip the creator (or the matcher) put on this line gets the benefit of the doubt.
      const score = found.score + (clip.assignedPart === line.key ? 0.2 : 0);
      if (!best || score > best.score || (score === best.score && clip.order > best.clip.order)) {
        best = { clip, start: found.start, end: found.end, score };
      }
    }
    if (best && best.score >= 0.5) {
      const words = best.clip.words.slice(best.start, best.end + 1);
      const before = best.clip.words[best.start - 1];
      const after = best.clip.words[best.end + 1];
      parts.set(line.key, {
        key: line.key,
        text: line.text,
        assetId: best.clip.assetId,
        clipDuration: best.clip.duration,
        words,
        in: words[0].s,
        out: words[words.length - 1].e,
        minIn: before ? before.e + 0.02 : 0,
        maxOut: after ? after.s - 0.02 : best.clip.duration,
      });
      continue;
    }
    // Nothing in the words matched, but a clip is sitting on this line. Use all of it.
    const assigned = speech.find((clip) => clip.assignedPart === line.key);
    if (assigned) parts.set(line.key, wholeClip(line.key, line.text, assigned));
  }

  let hookIds = script.hooks.filter((hook) => parts.has(`hook:${hook.id}`)).map((hook) => hook.id);
  let beatIds = script.beats.filter((beat) => parts.has(`beat:${beat.id}`)).map((beat) => beat.id);

  // The footage doesn't follow the script at all: use the clips in the order they were uploaded.
  if (hookIds.length + beatIds.length === 0 && speech.length > 0) {
    warnings.push("The clips don't match the script, so they are used in the order they were uploaded.");
    const queue = [...speech];
    const opener = script.hooks[0];
    if (opener && queue.length > 1) {
      parts.set(`hook:${opener.id}`, wholeClip(`hook:${opener.id}`, opener.text, queue.shift() as PlannerClip));
      hookIds = [opener.id];
    }
    for (const beat of script.beats) {
      const clip = queue.shift();
      if (!clip) break;
      parts.set(`beat:${beat.id}`, wholeClip(`beat:${beat.id}`, beat.text, clip));
    }
    beatIds = script.beats.filter((beat) => parts.has(`beat:${beat.id}`)).map((beat) => beat.id);
  }

  for (const hook of script.hooks) {
    if (!parts.has(`hook:${hook.id}`)) warnings.push(`No footage for the hook "${hook.text}", so it is not tested.`);
  }
  for (const [index, beat] of script.beats.entries()) {
    if (!parts.has(`beat:${beat.id}`)) warnings.push(`No footage for beat ${index + 1}, so it is left out.`);
  }

  // No hook was filmed: open on the first beat instead.
  if (hookIds.length === 0 && beatIds.length > 1) {
    const first = beatIds[0];
    const part = parts.get(`beat:${first}`) as SpokenPart;
    parts.set(`hook:${first}`, { ...part, key: `hook:${first}` });
    parts.delete(`beat:${first}`);
    hookIds = [first];
    beatIds = beatIds.slice(1);
  }

  const brollByBeat = new Map<string, PlannerClip[]>();
  for (const clip of brollPool) {
    if (!clip.assignedPart?.startsWith("beat:")) continue;
    const id = clip.assignedPart.slice(5);
    brollByBeat.set(id, [...(brollByBeat.get(id) ?? []), clip]);
  }

  return { parts, hookIds, beatIds, brollByBeat, brollPool, warnings };
}

// ---------------------------------------------------------------------------
// Edit styles
// ---------------------------------------------------------------------------

type StyleSpec = { gap: number; padIn: number; padOut: number };

const STYLES: Record<string, StyleSpec> = {
  // Cut every pause, and alternate a slight zoom on each cut.
  jump_cuts: { gap: 0.28, padIn: 0.06, padOut: 0.1 },
  // Tight, with a harder zoom on the line that matters.
  punch_in: { gap: 0.4, padIn: 0.08, padOut: 0.14 },
  // Leave the natural pauses in.
  clean: { gap: 1.1, padIn: 0.15, padOut: 0.26 },
};

type SpeechRange = { in: number; out: number; words: TranscriptWord[] };

/** Splits a spoken line at its pauses and trims the silence, according to the edit style. */
function speechRanges(part: SpokenPart, style: StyleSpec): SpeechRange[] {
  const limitOut = Math.min(part.maxOut, part.clipDuration - 0.05);
  if (part.words.length === 0) {
    return [{ in: Math.max(part.minIn, part.in), out: Math.min(limitOut, part.out), words: [] }];
  }
  const groups: TranscriptWord[][] = [[part.words[0]]];
  for (let index = 1; index < part.words.length; index += 1) {
    const gap = part.words[index].s - part.words[index - 1].e;
    if (gap > style.gap) groups.push([part.words[index]]);
    else groups[groups.length - 1].push(part.words[index]);
  }
  const ranges = groups.map((group) => ({
    in: Math.max(part.minIn, group[0].s - style.padIn),
    out: Math.min(limitOut, group[group.length - 1].e + style.padOut),
    words: group,
  }));
  for (let index = 1; index < ranges.length; index += 1) {
    if (ranges[index].in < ranges[index - 1].out) {
      const previous = ranges[index - 1].words;
      const middle = (previous[previous.length - 1].e + ranges[index].words[0].s) / 2;
      ranges[index - 1].out = middle;
      ranges[index].in = middle;
    }
  }
  return ranges.filter((range) => range.out - range.in >= 0.1);
}

function rangesLength(ranges: SpeechRange[]): number {
  return ranges.reduce((sum, range) => sum + snap(range.out - range.in), 0);
}

// ---------------------------------------------------------------------------
// Timeline assembly
// ---------------------------------------------------------------------------

type OutWord = { text: string; start: number; end: number };
type Timeline = {
  video: VideoSegment[];
  audio: AudioSegment[];
  words: OutWord[];
  spans: Map<string, { start: number; end: number }>;
  length: number;
  cuts: number;
};

function appendPart(
  timeline: Timeline,
  part: SpokenPart,
  ranges: SpeechRange[],
  zoomFor: (rangeIndex: number, rangeCount: number, cut: number) => number,
): void {
  const start = timeline.length;
  ranges.forEach((range, index) => {
    const length = snap(range.out - range.in);
    const out = round(range.in + length);
    timeline.audio.push({ kind: "clip", assetId: part.assetId, in: round(range.in), out, gain: 1 });
    timeline.video.push({
      kind: "clip",
      assetId: part.assetId,
      in: round(range.in),
      out,
      role: "a_roll",
      zoom: zoomFor(index, ranges.length, timeline.cuts),
    });
    for (const word of range.words) {
      const from = timeline.length + Math.max(0, word.s - range.in);
      const to = timeline.length + Math.min(length, Math.max(word.e - range.in, word.s - range.in + 0.08));
      timeline.words.push({ text: word.w, start: round(from), end: round(to) });
    }
    timeline.length = round(timeline.length + length);
    timeline.cuts += 1;
  });
  timeline.spans.set(part.key, { start, end: timeline.length });
}

function segmentLength(segment: VideoSegment): number {
  return segment.kind === "clip" ? segment.out - segment.in : segment.duration;
}

/** Replaces the picture between two times on the output timeline, leaving the audio alone. */
function replaceVideo(video: VideoSegment[], from: number, to: number, replacement: VideoSegment): VideoSegment[] {
  const result: VideoSegment[] = [];
  let cursor = 0;
  let placed = false;
  for (const segment of video) {
    const length = segmentLength(segment);
    const start = cursor;
    const end = cursor + length;
    cursor = end;
    if (end <= from + 1e-6 || start >= to - 1e-6) {
      result.push(segment);
      continue;
    }
    const keepBefore = from - start;
    const keepAfter = end - to;
    if (keepBefore > FRAME / 2) {
      result.push(
        segment.kind === "clip"
          ? { ...segment, out: round(segment.in + keepBefore) }
          : { ...segment, duration: round(keepBefore) },
      );
    }
    if (!placed) {
      result.push(replacement);
      placed = true;
    }
    if (keepAfter > FRAME / 2) {
      result.push(
        segment.kind === "clip"
          ? { ...segment, in: round(segment.out - keepAfter) }
          : { ...segment, duration: round(keepAfter) },
      );
    }
  }
  return result;
}

// ---------------------------------------------------------------------------
// Captions
// ---------------------------------------------------------------------------

function chunkWords(words: OutWord[], maxWords: number, maxChars: number, maxGap: number): OutWord[][] {
  const chunks: OutWord[][] = [];
  let current: OutWord[] = [];
  let chars = 0;
  for (const [index, word] of words.entries()) {
    const previous = words[index - 1];
    const breakBefore =
      current.length > 0 &&
      (current.length >= maxWords ||
        chars + word.text.length + 1 > maxChars ||
        (previous && word.start - previous.end > maxGap) ||
        (previous && /[.?!]$/.test(previous.text)));
    if (breakBefore) {
      chunks.push(current);
      current = [];
      chars = 0;
    }
    current.push(word);
    chars += word.text.length + 1;
  }
  if (current.length) chunks.push(current);
  return chunks;
}

const tidy = (text: string) => text.replace(/[.,;:]+$/g, "");

export function buildCaptions(
  words: OutWord[],
  style: "word" | "line" | "none",
  hidden: Array<{ start: number; end: number }>,
  total: number,
): CaptionCue[] {
  if (style === "none") return [];
  const visible = words.filter((word) => !hidden.some((span) => word.start >= span.start - 0.01 && word.start < span.end));
  const cues: CaptionCue[] = [];
  const chunks = style === "word" ? chunkWords(visible, 3, 16, 0.35) : chunkWords(visible, 6, 32, 0.5);
  chunks.forEach((chunk, chunkIndex) => {
    const nextChunk = chunks[chunkIndex + 1];
    const limit = Math.min(total, nextChunk ? nextChunk[0].start : total);
    const text = chunk.map((word, index) => (index === chunk.length - 1 ? tidy(word.text) : word.text)).join(" ");
    if (style === "line") {
      cues.push({
        start: chunk[0].start,
        end: round(Math.min(limit, chunk[chunk.length - 1].end + 0.3)),
        text,
      });
      return;
    }
    chunk.forEach((word, index) => {
      const next = chunk[index + 1];
      cues.push({
        start: word.start,
        end: round(next ? next.start : Math.min(limit, word.end + 0.22)),
        text,
        activeWord: index,
      });
    });
  });
  return cues.filter((cue) => cue.end - cue.start > 0.03);
}

// ---------------------------------------------------------------------------
// One variant
// ---------------------------------------------------------------------------

function chooseTightBeats(
  budget: number,
  beatIds: string[],
  lengthOf: (id: string) => number,
  preferred: string[] | undefined,
): string[] {
  const valid = (preferred ?? []).filter((id) => beatIds.includes(id));
  if (valid.length > 0 && valid.reduce((sum, id) => sum + lengthOf(id), 0) <= budget) {
    return beatIds.filter((id) => valid.includes(id));
  }
  if (beatIds.length === 0) return [];
  // Keep the first beat (the hook has to pay off), then the last, then fill from the top.
  const order = [beatIds[0], ...(beatIds.length > 1 ? [beatIds[beatIds.length - 1]] : []), ...beatIds.slice(1, -1)];
  const kept = new Set<string>();
  let used = 0;
  for (const id of order) {
    const length = lengthOf(id);
    if (kept.size === 0 || used + length <= budget) {
      kept.add(id);
      used += length;
    }
  }
  return beatIds.filter((id) => kept.has(id));
}

function buildVariant(
  input: PlannerInput,
  footage: ResolvedFootage,
  axes: VariantAxes,
  ordinal: number,
  label: string,
  changedAxis: string | null,
): PlannedVariant {
  const { script } = input;
  const style = STYLES[axes.style] ?? STYLES.jump_cuts;
  const baseHook = footage.hookIds[0];
  const hookId = axes.hook.startsWith("script:") ? axes.hook.slice(7) : baseHook;
  const hookPart = hookId ? footage.parts.get(`hook:${hookId}`) : undefined;
  const ranges = new Map<string, SpeechRange[]>();
  const rangesOf = (part: SpokenPart) => {
    let found = ranges.get(part.key);
    if (!found) {
      found = speechRanges(part, style);
      ranges.set(part.key, found);
    }
    return found;
  };
  const beatLength = (id: string) => rangesLength(rangesOf(footage.parts.get(`beat:${id}`) as SpokenPart));
  const hookLength = hookPart ? rangesLength(rangesOf(hookPart)) : 0;
  const ctaPart = footage.parts.get("cta");
  const ctaLength = ctaPart ? rangesLength(rangesOf(ctaPart)) : 0;

  let beats = footage.beatIds;
  let includeCta = Boolean(ctaPart);
  if (axes.length === "tight") {
    beats = chooseTightBeats(TIGHT_SECONDS - hookLength, footage.beatIds, beatLength, input.decisions?.tightKeep);
    const used = hookLength + beats.reduce((sum, id) => sum + beatLength(id), 0);
    includeCta = Boolean(ctaPart) && used + ctaLength <= TIGHT_SECONDS;
  }

  const timeline: Timeline = { video: [], audio: [], words: [], spans: new Map(), length: 0, cuts: 0 };
  const zoomFor = (partIndex: number) => (rangeIndex: number, rangeCount: number, cut: number) => {
    if (axes.style === "jump_cuts") return cut % 2 === 0 ? 1 : 1.09;
    if (axes.style === "punch_in") {
      const punch = rangeCount > 1 ? rangeIndex === rangeCount - 1 : partIndex % 2 === 1;
      return punch ? 1.16 : 1;
    }
    return 1;
  };

  let partIndex = 0;
  if (hookPart) {
    appendPart(timeline, hookPart, rangesOf(hookPart), zoomFor(partIndex));
    partIndex += 1;
  }
  for (const id of beats) {
    const part = footage.parts.get(`beat:${id}`) as SpokenPart;
    appendPart(timeline, part, rangesOf(part), zoomFor(partIndex));
    partIndex += 1;
  }
  if (includeCta && ctaPart) appendPart(timeline, ctaPart, rangesOf(ctaPart), zoomFor(partIndex));

  // A tight cut that is still too long loses whole segments from the end.
  if (axes.length === "tight") {
    while (timeline.length > TIGHT_SECONDS + 0.5 && timeline.audio.length > 2) {
      const dropped = timeline.audio.pop() as AudioSegment;
      timeline.video.pop();
      const length = dropped.kind === "clip" ? dropped.out - dropped.in : dropped.duration;
      timeline.length = round(timeline.length - length);
      timeline.words = timeline.words.filter((word) => word.start < timeline.length - 0.01);
    }
  }
  if (timeline.length < 3) {
    throw new PlanError("The matched footage adds up to less than three seconds, which is too short for a reel.");
  }

  const overlays: TextOverlay[] = [];
  const hiddenCaptions: Array<{ start: number; end: number }> = [];
  let video = timeline.video;
  const hookSpan = hookPart ? timeline.spans.get(hookPart.key) : undefined;
  let headlineFrom = 0;

  if (axes.hook === "cold_open" && hookSpan && footage.brollPool.length > 0) {
    const clip =
      footage.brollPool.find((candidate) => candidate.assetId === input.decisions?.coldOpenAssetId) ??
      [...footage.brollPool].sort((a, b) => b.duration - a.duration)[0];
    const length = snap(Math.min(hookSpan.end, clip.duration - 0.15));
    if (length >= 0.6) {
      video = replaceVideo(video, 0, length, {
        kind: "clip",
        assetId: clip.assetId,
        in: 0.05,
        out: round(0.05 + length),
        role: "b_roll",
        zoom: 1,
        label: "Cold open",
      });
    }
  }

  if (axes.hook === "text_only" && hookSpan && hookPart) {
    const behind = footage.beatIds[0] ? footage.parts.get(`beat:${footage.beatIds[0]}`) : hookPart;
    const source = behind ?? hookPart;
    video = replaceVideo(video, 0, hookSpan.end, {
      kind: "card",
      duration: round(hookSpan.end),
      assetId: source.assetId,
      at: round(Math.min(source.clipDuration - 0.6, source.in + 0.3)),
      label: "Text opener",
    });
    overlays.push({ kind: "opener", text: hookPart.text, start: 0, end: round(hookSpan.end) });
    hiddenCaptions.push({ start: 0, end: hookSpan.end });
    headlineFrom = hookSpan.end;
  }

  // B-roll cutaways over the beats they were shot for. The same in every variant.
  for (const id of beats) {
    const span = timeline.spans.get(`beat:${id}`);
    const clips = footage.brollByBeat.get(id);
    if (!span || !clips?.length) continue;
    let cursor = span.start + Math.max(0.6, (span.end - span.start) * 0.3);
    for (const clip of clips) {
      const room = span.end - 0.25 - cursor;
      const length = snap(Math.min(clip.duration - 0.2, 2.6, room));
      if (room < 1 || length < 1) break;
      video = replaceVideo(video, cursor, cursor + length, {
        kind: "clip",
        assetId: clip.assetId,
        in: 0.05,
        out: round(0.05 + length),
        role: "b_roll",
        zoom: 1,
      });
      cursor += length;
    }
  }

  if (axes.overlay.startsWith("headline:")) {
    const text = script.headlines[Number(axes.overlay.split(":")[1])];
    if (text) {
      overlays.push({
        kind: "headline",
        text,
        start: round(headlineFrom),
        end: round(Math.min(timeline.length - 0.1, headlineFrom + 3.4)),
      });
    }
  }

  const captionStyle = axes.captions === "line" ? "line" : axes.captions === "none" ? "none" : "word";
  const secondBeat = beats[1] ? timeline.spans.get(`beat:${beats[1]}`) : undefined;
  const coverAtSec = axes.copy.endsWith("_b")
    ? round(Math.min(timeline.length - 0.2, (secondBeat?.start ?? timeline.length * 0.4) + 0.4))
    : round(Math.min(0.8, timeline.length / 2));

  const defaultNote =
    changedAxis === null
      ? ordinal === 1
        ? "The reference cut. Every other variant changes one thing against this one."
        : `A combination: ${label.toLowerCase()}.`
      : `Same as the baseline except ${AXIS_LABELS[changedAxis as keyof typeof AXIS_LABELS].toLowerCase()}: ${axisValueLabel(
          changedAxis as keyof typeof AXIS_LABELS,
          axes[changedAxis as keyof VariantAxes],
          script,
        ).toLowerCase()}.`;

  return {
    ordinal,
    label,
    axes,
    changedAxis,
    cutPlan: {
      version: 1,
      canvas: { ...CANVAS },
      video,
      audio: timeline.audio,
      captions: {
        style: captionStyle,
        cues: buildCaptions(timeline.words, captionStyle, hiddenCaptions, timeline.length),
      },
      overlays,
      music:
        axes.audio === "trending" && input.trending
          ? {
              source: "instagram_audio",
              audioId: input.trending.audioId,
              title: input.trending.title,
              audioVolume: 22,
              videoVolume: 100,
            }
          : { source: "none" },
      post: {
        caption: axes.copy.startsWith("long") ? script.captionLong : script.captionShort,
        coverAtSec,
      },
      duration: timeline.length,
      notes: input.decisions?.notes?.[ordinal] ?? defaultNote,
    },
  };
}

/** How long the full cut runs in the baseline style. Decides whether a tight cut is worth testing. */
function fullLength(footage: ResolvedFootage): number {
  const style = STYLES.jump_cuts;
  let total = 0;
  const hook = footage.hookIds[0] ? footage.parts.get(`hook:${footage.hookIds[0]}`) : undefined;
  if (hook) total += rangesLength(speechRanges(hook, style));
  for (const id of footage.beatIds) {
    total += rangesLength(speechRanges(footage.parts.get(`beat:${id}`) as SpokenPart, style));
  }
  const cta = footage.parts.get("cta");
  if (cta) total += rangesLength(speechRanges(cta, style));
  return total;
}

export function axisContextFor(input: PlannerInput, footage: ResolvedFootage): AxisContext & { canTighten: boolean } {
  return {
    hookIds: footage.hookIds,
    hasBroll: footage.brollPool.length > 0,
    headlineCount: input.script.headlines.length,
    hasTrendingAudio: Boolean(input.trending),
    canTighten: fullLength(footage) > TIGHT_SECONDS + 1.5 && footage.beatIds.length > 1,
  };
}

export type PlanResult = { variants: PlannedVariant[]; warnings: string[]; footage: ResolvedFootage };

/** Plans every variant for a project. Throws PlanError when there is nothing usable to cut. */
export function planVariants(input: PlannerInput): PlanResult {
  const footage = resolveFootage(input.script, input.clips);
  if (footage.hookIds.length + footage.beatIds.length === 0) {
    throw new PlanError(
      "None of the uploaded clips could be matched to the script. Upload the A-roll, or drag a clip onto a shot.",
    );
  }
  const context = axisContextFor(input, footage);
  const locked = { ...input.locked };
  if (!context.canTighten) locked.length = "full";
  const matrix = buildVariantMatrix(context, input.count, locked, input.script);
  const variants = matrix.map((entry, index) =>
    buildVariant(input, footage, entry.axes, index + 1, entry.label, entry.changedAxis),
  );
  const warnings = [...footage.warnings];
  if (variants.length < input.count) {
    warnings.push(
      `Only ${variants.length} distinct variants can be made from this footage and these locks, not ${input.count}.`,
    );
  }
  return { variants, warnings, footage };
}
