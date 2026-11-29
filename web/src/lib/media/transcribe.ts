import "server-only";
import fs from "node:fs/promises";
import path from "node:path";
import { env } from "@/lib/env";
import type { Transcript, TranscriptWord } from "@/types/domain";
import { CommandError, ffmpeg, run } from "./ffmpeg";

type WhisperJson = {
  text?: string;
  segments?: Array<{ words?: Array<{ word: string; start: number; end: number }> }>;
};

function fromWhisper(data: WhisperJson, source: Transcript["source"]): Transcript {
  const words: TranscriptWord[] = [];
  for (const segment of data.segments ?? []) {
    for (const word of segment.words ?? []) {
      const text = word.word.trim();
      if (!text) continue;
      // Whisper stretches a word back over the silence before it. Cap how long
      // a word can be so cuts land on the speech, not on the pause.
      const longest = 0.28 + text.length * 0.07;
      const start = Math.max(word.start, word.end - longest);
      words.push({ w: text, s: Number(start.toFixed(2)), e: Number(word.end.toFixed(2)) });
    }
  }
  return { text: words.map((word) => word.w).join(" "), words, source };
}

let whisperMissing = false;

/** Word-level transcripts from the local Whisper command line tool, for several files in one run. */
async function withLocalWhisper(files: string[], workDir: string): Promise<Map<string, Transcript> | null> {
  if (whisperMissing) return null;
  // Whisper names its output after the input file, and stored clips all share
  // a filename, so each one gets a uniquely named link for the run.
  const links: string[] = [];
  for (const [index, file] of files.entries()) {
    const link = path.join(workDir, `speech-${index}${path.extname(file) || ".mp4"}`);
    await fs.rm(link, { force: true });
    await fs.symlink(file, link);
    links.push(link);
  }
  try {
    await run(
      env.whisperPath,
      [
        ...links,
        "--model",
        env.whisperModel,
        "--language",
        "en",
        "--word_timestamps",
        "True",
        "--output_format",
        "json",
        "--output_dir",
        workDir,
        "--fp16",
        "False",
        "--verbose",
        "False",
      ],
      // Homebrew's Whisper links two copies of OpenMP and aborts without this.
      { timeoutMs: 20 * 60_000, env: { KMP_DUPLICATE_LIB_OK: "TRUE" } },
    );
  } catch (error) {
    if (error instanceof CommandError && error.message.includes("not installed")) {
      whisperMissing = true;
      console.warn("[transcribe] Whisper is not installed. Captions will use estimated timings.");
      return null;
    }
    throw error;
  }
  const results = new Map<string, Transcript>();
  for (const [index, file] of files.entries()) {
    try {
      const data = JSON.parse(await fs.readFile(path.join(workDir, `speech-${index}.json`), "utf8")) as WhisperJson;
      results.set(file, fromWhisper(data, "whisper"));
    } catch {
      // Whisper skipped this file (no speech it could read).
    }
  }
  return results;
}

/** Hosted transcription, used when a key is set and local Whisper is not available. */
async function withOpenAi(file: string, index: number, workDir: string): Promise<Transcript | null> {
  const key = env.openaiKey;
  if (!key) return null;
  const audio = path.join(workDir, `speech-${index}.m4a`);
  await ffmpeg(["-i", file, "-vn", "-ac", "1", "-ar", "16000", "-c:a", "aac", "-b:a", "48k", audio]);
  const form = new FormData();
  form.set("file", new Blob([await fs.readFile(audio)], { type: "audio/mp4" }), "audio.m4a");
  form.set("model", "whisper-1");
  form.set("response_format", "verbose_json");
  form.append("timestamp_granularities[]", "word");
  const response = await fetch("https://api.openai.com/v1/audio/transcriptions", {
    method: "POST",
    headers: { authorization: `Bearer ${key}` },
    body: form,
  });
  if (!response.ok) throw new Error(`Transcription failed (${response.status}): ${await response.text()}`);
  const data = (await response.json()) as { words?: Array<{ word: string; start: number; end: number }> };
  return fromWhisper({ segments: [{ words: data.words ?? [] }] }, "openai");
}

/**
 * Transcribes clips with word-level timestamps. A clip that has no speech
 * comes back with no words. Returns null for a clip when no transcription
 * service is available at all.
 */
export async function transcribe(files: string[], workDir: string): Promise<Map<string, Transcript | null>> {
  const results = new Map<string, Transcript | null>();
  if (files.length === 0) return results;
  const local = await withLocalWhisper(files, workDir);
  for (const [index, file] of files.entries()) {
    if (local) {
      results.set(file, local.get(file) ?? { text: "", words: [], source: "whisper" });
    } else {
      results.set(file, await withOpenAi(file, index, workDir));
    }
  }
  return results;
}

/** Spreads the words of a known script evenly over a clip. A stand-in when nothing can listen to it. */
export function estimateTranscript(text: string, duration: number): Transcript {
  const tokens = text.split(/\s+/).filter(Boolean);
  const start = Math.min(0.25, duration * 0.05);
  const end = Math.max(start + 0.1, duration - Math.min(0.3, duration * 0.05));
  const weights = tokens.map((token) => 1 + token.length / 5);
  const total = weights.reduce((sum, weight) => sum + weight, 0) || 1;
  let cursor = start;
  const words = tokens.map((token, index) => {
    const length = ((end - start) * weights[index]) / total;
    const word = { w: token, s: Number(cursor.toFixed(2)), e: Number((cursor + length * 0.92).toFixed(2)) };
    cursor += length;
    return word;
  });
  return { text: tokens.join(" "), words, source: "estimated" };
}
