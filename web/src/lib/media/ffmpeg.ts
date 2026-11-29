import "server-only";
import { spawn } from "node:child_process";
import { env } from "@/lib/env";

export class CommandError extends Error {
  constructor(
    message: string,
    readonly stderr: string,
  ) {
    super(message);
  }
}

type RunOptions = { timeoutMs?: number; input?: string; env?: Record<string, string> };

/** Runs a command and resolves with its output. Rejects with the end of stderr if it fails. */
export function run(command: string, args: string[], options: RunOptions = {}): Promise<{ stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      stdio: ["pipe", "pipe", "pipe"],
      env: options.env ? { ...process.env, ...options.env } : process.env,
    });
    let stdout = "";
    let stderr = "";
    const cap = 4_000_000;
    child.stdout.on("data", (chunk: Buffer) => {
      if (stdout.length < cap) stdout += chunk.toString();
    });
    child.stderr.on("data", (chunk: Buffer) => {
      stderr += chunk.toString();
      if (stderr.length > cap) stderr = stderr.slice(-cap / 2);
    });
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      reject(new CommandError(`${command} timed out after ${Math.round((options.timeoutMs ?? 0) / 1000)}s.`, stderr));
    }, options.timeoutMs ?? 10 * 60_000);
    child.on("error", (error: NodeJS.ErrnoException) => {
      clearTimeout(timer);
      reject(
        error.code === "ENOENT"
          ? new CommandError(`"${command}" is not installed or not on the PATH.`, "")
          : new CommandError(error.message, stderr),
      );
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      if (code === 0) resolve({ stdout, stderr });
      else reject(new CommandError(`${command} exited with code ${code}: ${stderr.trim().split("\n").slice(-6).join(" | ")}`, stderr));
    });
    if (options.input) child.stdin.write(options.input);
    child.stdin.end();
  });
}

export function ffmpeg(args: string[], options: RunOptions = {}): Promise<{ stdout: string; stderr: string }> {
  return run(env.ffmpegPath, ["-hide_banner", "-nostdin", "-y", ...args], options);
}

export type Probe = {
  duration: number;
  width: number;
  height: number;
  fps: number;
  hasVideo: boolean;
  hasAudio: boolean;
};

type ProbeStream = {
  codec_type?: string;
  width?: number;
  height?: number;
  duration?: string;
  avg_frame_rate?: string;
  side_data_list?: Array<{ rotation?: number }>;
  tags?: { rotate?: string };
};

export async function probe(file: string): Promise<Probe> {
  const { stdout } = await run(env.ffprobePath, [
    "-v",
    "error",
    "-print_format",
    "json",
    "-show_format",
    "-show_streams",
    file,
  ]);
  const data = JSON.parse(stdout) as { format?: { duration?: string }; streams?: ProbeStream[] };
  const video = data.streams?.find((stream) => stream.codec_type === "video");
  const audio = data.streams?.find((stream) => stream.codec_type === "audio");
  const rotation = Math.abs(
    Number(video?.side_data_list?.find((entry) => typeof entry.rotation === "number")?.rotation ?? video?.tags?.rotate ?? 0),
  );
  const turned = rotation === 90 || rotation === 270;
  const [num, den] = (video?.avg_frame_rate ?? "30/1").split("/").map(Number);
  return {
    duration: Number(data.format?.duration ?? video?.duration ?? audio?.duration ?? 0) || 0,
    // Phones store portrait video as landscape plus a rotation flag.
    width: (turned ? video?.height : video?.width) ?? 0,
    height: (turned ? video?.width : video?.height) ?? 0,
    fps: den ? num / den : 30,
    hasVideo: Boolean(video),
    hasAudio: Boolean(audio),
  };
}

/** Saves one frame as a small JPEG. */
export async function thumbnail(file: string, atSeconds: number, output: string, width = 360): Promise<void> {
  await ffmpeg([
    "-ss",
    Math.max(0, atSeconds).toFixed(2),
    "-i",
    file,
    "-frames:v",
    "1",
    "-vf",
    `scale=${width}:-2`,
    "-q:v",
    "5",
    output,
  ]);
}

/** Mean and peak volume of a file's audio, in dB. */
export async function volume(file: string): Promise<{ mean: number; max: number } | null> {
  const { stderr } = await ffmpeg(["-i", file, "-vn", "-af", "volumedetect", "-f", "null", "-"]);
  const mean = /mean_volume:\s*(-?[\d.]+) dB/.exec(stderr);
  const max = /max_volume:\s*(-?[\d.]+) dB/.exec(stderr);
  return mean && max ? { mean: Number(mean[1]), max: Number(max[1]) } : null;
}
