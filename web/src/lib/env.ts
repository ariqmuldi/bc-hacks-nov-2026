import "server-only";
import fs from "node:fs";
import path from "node:path";
import { randomBytes } from "node:crypto";

function opt(name: string): string | null {
  const value = process.env[name];
  return value && value.trim() ? value.trim() : null;
}

function num(name: string, fallback: number): number {
  const raw = opt(name);
  if (!raw) return fallback;
  const parsed = Number(raw);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

/** Where the embedded database, uploads and renders live when nothing else is configured. */
export function dataDir(): string {
  // The data folder is outside the build, so keep the bundler from tracing it.
  return path.resolve(/* turbopackIgnore: true */ opt("DATA_DIR") ?? path.join(process.cwd(), ".data"));
}

let cachedSecret: string | null = null;

/**
 * Signs file URLs and encrypts stored Instagram tokens. Set APP_SECRET in any
 * shared or deployed environment. Without it a random secret is kept in the
 * data directory so a local setup keeps working across restarts.
 */
export function appSecret(): string {
  if (cachedSecret) return cachedSecret;
  const fromEnv = opt("APP_SECRET");
  if (fromEnv) {
    cachedSecret = fromEnv;
    return fromEnv;
  }
  const file = path.join(dataDir(), "app-secret");
  try {
    cachedSecret = fs.readFileSync(file, "utf8").trim();
  } catch {
    fs.mkdirSync(dataDir(), { recursive: true });
    cachedSecret = randomBytes(32).toString("hex");
    fs.writeFileSync(file, cachedSecret, { mode: 0o600 });
  }
  return cachedSecret;
}

export const env = {
  get isProduction() {
    return process.env.NODE_ENV === "production";
  },
  /** The URL people open the app at. Used in emails and OAuth redirects. */
  get appUrl() {
    return (opt("APP_URL") ?? "http://localhost:3000").replace(/\/$/, "");
  },
  /**
   * A URL Meta's servers can reach, for example a tunnel to this machine.
   * Instagram downloads each reel from a public URL before publishing it.
   */
  get publicBaseUrl() {
    return opt("PUBLIC_BASE_URL")?.replace(/\/$/, "") ?? null;
  },
  get databaseUrl() {
    return opt("DATABASE_URL");
  },
  get google() {
    const clientId = opt("GOOGLE_CLIENT_ID");
    const clientSecret = opt("GOOGLE_CLIENT_SECRET");
    return clientId && clientSecret ? { clientId, clientSecret } : null;
  },
  get resend() {
    const apiKey = opt("RESEND_API_KEY");
    return apiKey ? { apiKey, from: opt("EMAIL_FROM") ?? "Trialcut <onboarding@resend.dev>" } : null;
  },
  get meta() {
    const appId = opt("META_APP_ID");
    const appSecret = opt("META_APP_SECRET");
    return appId && appSecret
      ? { appId, appSecret, graphVersion: opt("META_GRAPH_VERSION") ?? "v27.0" }
      : null;
  },
  get anthropic() {
    const configured = Boolean(opt("ANTHROPIC_API_KEY") ?? opt("ANTHROPIC_AUTH_TOKEN"));
    return { configured, model: opt("ANTHROPIC_MODEL") ?? "claude-opus-5-5" };
  },
  get s3() {
    const bucket = opt("S3_BUCKET");
    const accessKeyId = opt("S3_ACCESS_KEY_ID");
    const secretAccessKey = opt("S3_SECRET_ACCESS_KEY");
    if (!bucket || !accessKeyId || !secretAccessKey) return null;
    return {
      bucket,
      accessKeyId,
      secretAccessKey,
      region: opt("S3_REGION") ?? "auto",
      endpoint: opt("S3_ENDPOINT"),
      /** Public base URL of the bucket, for example an R2 public domain. */
      publicUrl: opt("S3_PUBLIC_URL")?.replace(/\/$/, "") ?? null,
    };
  },
  get pexelsKey() {
    return opt("PEXELS_API_KEY");
  },
  get ffmpegPath() {
    return opt("FFMPEG_PATH") ?? "ffmpeg";
  },
  get ffprobePath() {
    return opt("FFPROBE_PATH") ?? "ffprobe";
  },
  get whisperPath() {
    return opt("WHISPER_PATH") ?? "whisper";
  },
  get whisperModel() {
    return opt("WHISPER_MODEL") ?? "small.en";
  },
  get openaiKey() {
    return opt("OPENAI_API_KEY");
  },
  /** How many variants render at once. */
  get renderConcurrency() {
    return Math.min(6, Math.max(1, Math.round(num("RENDER_CONCURRENCY", 3))));
  },
  /**
   * Length of one "test hour" when Instagram is simulated, in milliseconds.
   * The default makes the 24-hour check-in arrive after about a minute.
   */
  get simulatedHourMs() {
    return Math.round(num("SIMULATED_HOUR_MS", 2500));
  },
  /** Lets anyone open the seeded demo account from the sign-in page. */
  get demoLoginEnabled() {
    return opt("DEMO_LOGIN") !== "0";
  },
};

export type IntegrationStatus = {
  key: string;
  label: string;
  live: boolean;
  detail: string;
};

/** What is wired to a real service and what is running on a local stand-in. */
export function integrationStatus(): IntegrationStatus[] {
  return [
    {
      key: "claude",
      label: "Claude",
      live: env.anthropic.configured,
      detail: env.anthropic.configured
        ? `Profile, ideas, scripts and cut plans use ${env.anthropic.model}.`
        : "No ANTHROPIC_API_KEY, so writing falls back to built-in templates.",
    },
    {
      key: "instagram",
      label: "Instagram",
      live: Boolean(env.meta),
      detail: env.meta
        ? "Facebook Login is configured. Accounts connect for real."
        : "No META_APP_ID, so accounts, posting and insights are simulated.",
    },
    {
      key: "database",
      label: "Database",
      live: Boolean(env.databaseUrl),
      detail: env.databaseUrl
        ? "Postgres at DATABASE_URL."
        : "Embedded Postgres (PGlite) in the local data folder.",
    },
    {
      key: "storage",
      label: "Storage",
      live: Boolean(env.s3),
      detail: env.s3 ? `S3 bucket ${env.s3.bucket}.` : "Files are kept in the local data folder.",
    },
    {
      key: "email",
      label: "Email",
      live: Boolean(env.resend),
      detail: env.resend
        ? "Sign-in links are sent with Resend."
        : "No RESEND_API_KEY, so sign-in links are shown on screen.",
    },
    {
      key: "google",
      label: "Google sign-in",
      live: Boolean(env.google),
      detail: env.google ? "Configured." : "No GOOGLE_CLIENT_ID, so only email links work.",
    },
  ];
}
