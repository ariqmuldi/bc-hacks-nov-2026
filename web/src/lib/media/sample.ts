import "server-only";
import fs from "node:fs/promises";
import path from "node:path";
import type { Script } from "@/types/domain";
import { CommandError, ffmpeg, run } from "./ffmpeg";
import { sampleBackdrop } from "./frames";

// Generates stand-in footage for a script, so the whole pipeline can be tried
// without filming: each line is read by the system voice over a placeholder
// picture. Clearly labelled as sample footage on screen.

export type SampleClip = {
  file: string;
  filename: string;
  kind: "a_roll" | "b_roll";
  /** The text spoken in the clip. Empty for B-roll. */
  text: string;
};

const A_TINTS: Array<[string, string]> = [
  ["#4b5560", "#1d2126"],
  ["#5a4a41", "#231c18"],
  ["#43543f", "#1a2118"],
  ["#51435a", "#1f1a24"],
];

const B_ROLL = [
  { name: "typing", label: "Hands typing on a laptop", colors: "c0=0x23395b:c1=0x0b132b:c2=0x3a506b" },
  { name: "notebook", label: "Close-up of a notebook", colors: "c0=0x5f4b32:c1=0x2a1f14:c2=0x8a6f4d" },
  { name: "walking", label: "Walking shot outside", colors: "c0=0x2f5d50:c1=0x12261f:c2=0x5c8d7a" },
  { name: "desk", label: "Wide shot of the workspace", colors: "c0=0x4a3f55:c1=0x1b1622:c2=0x7a6a8c" },
];

async function speak(text: string, output: string): Promise<boolean> {
  try {
    await run("say", ["-o", output, "--data-format=LEI16@24000", text], { timeoutMs: 60_000 });
    return true;
  } catch (error) {
    if (error instanceof CommandError) return false;
    throw error;
  }
}

/** Creates one A-roll clip per hook, beat and closing line, plus a few B-roll clips. */
export async function generateSampleFootage(script: Script, workDir: string): Promise<SampleClip[]> {
  const clips: SampleClip[] = [];
  const parts: Array<{ slug: string; title: string; text: string }> = [
    ...script.hooks.map((hook, index) => ({ slug: `hook-${index + 1}`, title: `Hook ${index + 1}`, text: hook.text })),
    ...script.beats.map((beat, index) => ({ slug: `beat-${index + 1}`, title: `Beat ${index + 1}`, text: beat.text })),
    ...(script.cta ? [{ slug: "closing", title: "Closing line", text: script.cta }] : []),
  ];

  for (const [index, part] of parts.entries()) {
    const image = path.join(workDir, `${part.slug}.png`);
    await fs.writeFile(
      image,
      await sampleBackdrop(1080, 1920, {
        kind: "a_roll",
        title: part.title,
        subtitle: "Read by the system voice",
        tint: A_TINTS[index % A_TINTS.length],
      }),
    );
    const speech = path.join(workDir, `${part.slug}.wav`);
    const file = path.join(workDir, `${part.slug}.mp4`);
    const spoken = await speak(part.text, speech);
    if (spoken) {
      // A little room before and after the line, like a real take.
      await ffmpeg([
        "-loop", "1", "-framerate", "30", "-i", image,
        "-i", speech,
        "-af", "adelay=450:all=1,apad=pad_dur=0.7",
        "-shortest",
        "-c:v", "libx264", "-preset", "veryfast", "-tune", "stillimage", "-pix_fmt", "yuv420p", "-r", "30",
        "-c:a", "aac", "-ar", "48000", "-ac", "2",
        file,
      ]);
    } else {
      // No system voice on this machine: a quiet clip of about the right length.
      const seconds = Math.max(2, part.text.split(/\s+/).length / 2.6 + 1);
      await ffmpeg([
        "-loop", "1", "-framerate", "30", "-i", image,
        "-f", "lavfi", "-i", "sine=frequency=180:sample_rate=48000",
        "-t", seconds.toFixed(2),
        "-af", "volume=0.05",
        "-c:v", "libx264", "-preset", "veryfast", "-tune", "stillimage", "-pix_fmt", "yuv420p", "-r", "30",
        "-c:a", "aac", "-ar", "48000", "-ac", "2",
        file,
      ]);
    }
    clips.push({ file, filename: `${part.slug}.mp4`, kind: "a_roll", text: part.text });
  }

  for (const shot of B_ROLL) {
    const image = path.join(workDir, `broll-${shot.name}.png`);
    await fs.writeFile(
      image,
      await sampleBackdrop(1080, 1920, { kind: "b_roll", title: "B-roll", subtitle: shot.label, tint: ["#00000000", "#00000000"] }),
    );
    const file = path.join(workDir, `broll-${shot.name}.mp4`);
    await ffmpeg([
      "-f", "lavfi", "-i", `gradients=s=1080x1920:${shot.colors}:n=3:speed=0.02:r=30`,
      "-loop", "1", "-framerate", "30", "-i", image,
      "-filter_complex", "[0:v][1:v]overlay=0:0:format=auto,format=yuv420p[v]",
      "-map", "[v]",
      "-t", "4.5",
      "-c:v", "libx264", "-preset", "veryfast", "-pix_fmt", "yuv420p", "-r", "30",
      "-an",
      file,
    ]);
    clips.push({ file, filename: `broll-${shot.name.replace(/\s+/g, "-")}.mp4`, kind: "b_roll", text: "" });
  }
  return clips;
}

export const SAMPLE_BROLL_LABELS: Record<string, string> = Object.fromEntries(
  B_ROLL.map((shot) => [`broll-${shot.name}.mp4`, shot.label]),
);
