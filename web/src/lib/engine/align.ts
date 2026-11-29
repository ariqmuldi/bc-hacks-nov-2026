import type { TranscriptWord } from "@/types/domain";

// Finds where a line of the script was said inside a clip's transcript. It is
// a local sequence alignment over words, so it copes with ad-libs, small
// transcription mistakes, and one long take that contains the whole script.

const NUMBER_WORDS: Record<string, string> = {
  zero: "0", one: "1", two: "2", three: "3", four: "4", five: "5", six: "6",
  seven: "7", eight: "8", nine: "9", ten: "10", eleven: "11", twelve: "12",
  twenty: "20", thirty: "30", forty: "40", fifty: "50", hundred: "100",
};

export function normalizeToken(word: string): string {
  const cleaned = word
    .toLowerCase()
    .replace(/[’']/g, "")
    .replace(/[^a-z0-9]/g, "");
  return NUMBER_WORDS[cleaned] ?? cleaned;
}

export function tokenize(text: string): string[] {
  return text.split(/\s+/).map(normalizeToken).filter(Boolean);
}

function similar(a: string, b: string): number {
  if (a === b) return 2;
  if (a.length >= 4 && b.length >= 4 && (a.startsWith(b.slice(0, 4)) || b.startsWith(a.slice(0, 4)))) return 1;
  return -1;
}

export type Alignment = {
  /** Index of the first and last transcript word that belong to the line. */
  start: number;
  end: number;
  /** 0 to 1: how much of the line was found. */
  score: number;
};

/** Returns the stretch of `words` that best matches `text`, or null if nothing resembles it. */
export function alignText(text: string, words: TranscriptWord[]): Alignment | null {
  const target = tokenize(text);
  const spoken = words.map((word) => normalizeToken(word.w));
  if (target.length === 0 || spoken.length === 0) return null;

  const rows = target.length + 1;
  const cols = spoken.length + 1;
  const score = new Float32Array(rows * cols);
  const from = new Uint8Array(rows * cols); // 1 = diagonal, 2 = up (skip a script word), 3 = left (extra spoken word)
  let best = 0;
  let bestAt = 0;
  for (let i = 1; i < rows; i += 1) {
    for (let j = 1; j < cols; j += 1) {
      const index = i * cols + j;
      // An empty transcript token is punctuation or noise. Let it pass for free.
      const pair = spoken[j - 1] ? similar(target[i - 1], spoken[j - 1]) : -0.2;
      const diagonal = score[(i - 1) * cols + (j - 1)] + pair;
      const up = score[(i - 1) * cols + j] - 1;
      const left = score[i * cols + (j - 1)] - (spoken[j - 1] ? 0.7 : 0);
      let value = 0;
      let step = 0;
      if (diagonal > value) {
        value = diagonal;
        step = 1;
      }
      if (up > value) {
        value = up;
        step = 2;
      }
      if (left > value) {
        value = left;
        step = 3;
      }
      score[index] = value;
      from[index] = step;
      if (value > best) {
        best = value;
        bestAt = index;
      }
    }
  }
  if (best <= 0) return null;

  let i = Math.floor(bestAt / cols);
  let j = bestAt % cols;
  const end = j - 1;
  let start = end;
  let matched = 0;
  while (i > 0 && j > 0 && from[i * cols + j] !== 0) {
    const step = from[i * cols + j];
    if (step === 1) {
      if (similar(target[i - 1], spoken[j - 1]) > 0) matched += 1;
      start = j - 1;
      i -= 1;
      j -= 1;
    } else if (step === 2) {
      i -= 1;
    } else {
      start = j - 1;
      j -= 1;
    }
  }
  return { start, end, score: matched / target.length };
}

/** Rough similarity of two short descriptions, 0 to 1. Used to match B-roll to the shot list. */
export function textOverlap(a: string, b: string): number {
  const stop = new Set(["the", "a", "an", "of", "on", "in", "at", "to", "and", "with", "from", "shot", "clip", "mp4", "mov", "img", "video"]);
  const left = new Set(tokenize(a.replace(/[-_.]/g, " ")).filter((token) => token.length > 2 && !stop.has(token)));
  const right = new Set(tokenize(b.replace(/[-_.]/g, " ")).filter((token) => token.length > 2 && !stop.has(token)));
  if (left.size === 0 || right.size === 0) return 0;
  let shared = 0;
  for (const token of left) {
    for (const other of right) {
      if (token === other || (token.length >= 4 && other.length >= 4 && (token.startsWith(other.slice(0, 4)) || other.startsWith(token.slice(0, 4))))) {
        shared += 1;
        break;
      }
    }
  }
  return shared / Math.min(left.size, right.size);
}
