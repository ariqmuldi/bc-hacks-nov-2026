// Shared domain types. This file has no server imports, so client components can use it.

export const APP_NAME = "Trialcut";

export type OnboardingStep =
  | "connect"
  | "import"
  | "questions"
  | "competitors"
  | "profile"
  | "done";

export type IgMode = "none" | "simulated" | "live";
export type PrimaryMetric = "score" | "views" | "shares" | "saves";
export type GraduationStrategy = "MANUAL" | "SS_PERFORMANCE";

export type CreatorSettings = {
  primaryMetric: PrimaryMetric;
  graduationStrategy: GraduationStrategy;
  defaultVariantCount: number;
  faceless: { enabled: boolean; dailyCap: number; requireApproval: boolean };
};

export const DEFAULT_SETTINGS: CreatorSettings = {
  primaryMetric: "score",
  graduationStrategy: "MANUAL",
  defaultVariantCount: 12,
  faceless: { enabled: false, dailyCap: 2, requireApproval: true },
};

export const REEL_FORMATS = [
  "talking_head",
  "broll_text",
  "list",
  "story",
  "pov",
  "quote",
] as const;
export type ReelFormat = (typeof REEL_FORMATS)[number];

export const FORMAT_LABELS: Record<ReelFormat, string> = {
  talking_head: "Talking head",
  broll_text: "B-roll with text",
  list: "List",
  story: "Story",
  pov: "POV",
  quote: "Quote or claim",
};

export const HOOK_TYPES = [
  "question",
  "bold_claim",
  "story",
  "number",
  "contrarian",
  "how_to",
] as const;
export type HookType = (typeof HOOK_TYPES)[number];

export const HOOK_TYPE_LABELS: Record<HookType, string> = {
  question: "Question",
  bold_claim: "Bold claim",
  story: "Story",
  number: "Number or list",
  contrarian: "Contrarian",
  how_to: "How-to",
};

export type ScriptHook = { id: string; text: string; type: HookType };
export type ScriptBeat = { id: string; text: string };

/** Everything the creator reads on camera, plus the copy the variants draw from. */
export type Script = {
  hooks: ScriptHook[];
  beats: ScriptBeat[];
  cta: string;
  /** 2 to 3 wordings of the core claim, used as on-screen headlines. */
  headlines: string[];
  captionShort: string;
  captionLong: string;
};

export type ProfileAnswers = {
  niche: string;
  audience: string;
  feeling: string;
  formats: ReelFormat[];
  cadence: string;
};

export type ProfileLearning = {
  at: string;
  kind: "test_result" | "idea_dismissed" | "edit";
  text: string;
  projectId?: string;
  ideaId?: string;
};

export type TranscriptWord = { w: string; s: number; e: number };
export type Transcript = {
  text: string;
  words: TranscriptWord[];
  source: "whisper" | "openai" | "estimated";
};

// ---------------------------------------------------------------------------
// Variant axes
// ---------------------------------------------------------------------------

export const AXIS_KEYS = [
  "hook",
  "style",
  "captions",
  "length",
  "overlay",
  "audio",
  "copy",
] as const;
export type AxisKey = (typeof AXIS_KEYS)[number];

/** The axis values one variant uses. Stored on the variant so results can say why it won. */
export type VariantAxes = Record<AxisKey, string>;

export const AXIS_LABELS: Record<AxisKey, string> = {
  hook: "Hook",
  style: "Edit style",
  captions: "Captions",
  length: "Length",
  overlay: "Text overlay",
  audio: "Audio",
  copy: "Post copy",
};

export const AXIS_HELP: Record<AxisKey, string> = {
  hook: "The first 1 to 3 seconds",
  style: "Pacing and visual treatment",
  captions: "On-screen word captions",
  length: "How much of the body is kept",
  overlay: "The headline on screen",
  audio: "What plays under the voice",
  copy: "Caption and cover frame",
};

// ---------------------------------------------------------------------------
// Cut plan: the structured edit one variant is rendered from
// ---------------------------------------------------------------------------

export type VideoSegment =
  | {
      kind: "clip";
      assetId: string;
      /** Seconds into the source clip. */
      in: number;
      out: number;
      role: "a_roll" | "b_roll";
      /** 1 = no zoom. 1.12 = a 12% punch-in. */
      zoom: number;
      label?: string;
    }
  | {
      /** A still frame from a clip, blurred and dimmed, used behind a text opener. */
      kind: "card";
      duration: number;
      assetId: string;
      at: number;
      label?: string;
    };

export type AudioSegment =
  | { kind: "clip"; assetId: string; in: number; out: number; gain: number }
  | { kind: "silence"; duration: number };

export type CaptionCue = {
  /** Seconds on the output timeline. */
  start: number;
  end: number;
  text: string;
  /** Present for word-by-word captions: the word being spoken in this cue. */
  activeWord?: number;
};

export type TextOverlay = {
  kind: "headline" | "opener";
  text: string;
  start: number;
  end: number;
};

export type CutPlan = {
  version: 1;
  canvas: { width: number; height: number; fps: number };
  /** Picture, played back to back. */
  video: VideoSegment[];
  /** Voice, played back to back. Same total length as `video`. */
  audio: AudioSegment[];
  captions: { style: "word" | "line" | "none"; cues: CaptionCue[] };
  overlays: TextOverlay[];
  /**
   * Instagram attaches a trending track when the reel is published, so the
   * rendered file keeps the original audio and this only records the choice.
   */
  music:
    | { source: "none" }
    | {
        source: "instagram_audio";
        audioId: string;
        title: string;
        audioVolume: number;
        videoVolume: number;
      };
  post: { caption: string; coverAtSec: number };
  duration: number;
  notes: string;
};

export type QaCheckName = "duration" | "aspect" | "captions" | "audio" | "streams";
export type QaCheck = { name: QaCheckName; ok: boolean; detail: string };
export type QaReport = { ok: boolean; attempts: number; checks: QaCheck[] };

export type FacelessFormat = "text_over_broll" | "pov" | "quote";
export const FACELESS_LABELS: Record<FacelessFormat, string> = {
  text_over_broll: "Text over B-roll",
  pov: "POV",
  quote: "Quote or claim",
};

export type FacelessSpec = {
  format: FacelessFormat;
  /** Each entry is one on-screen wording. Variants test them against each other. */
  lines: string[][];
  seconds: number;
};

export type MetricTotals = {
  views: number;
  reach: number;
  likes: number;
  comments: number;
  shares: number;
  saves: number;
  /** 0 to 1. Share of views skipped in the first 3 seconds. */
  skipRate: number;
  /** Average seconds watched per view. */
  watchTimeSec: number;
};

export const CHECKPOINT_HOURS = [1, 6, 24, 48] as const;
export type CheckpointHours = (typeof CHECKPOINT_HOURS)[number];

export type JobStatus = "queued" | "running" | "done" | "failed";
