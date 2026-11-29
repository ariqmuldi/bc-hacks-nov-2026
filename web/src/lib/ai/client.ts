import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import type { z } from "zod";
import { env } from "@/lib/env";

let client: Anthropic | null = null;

function anthropic(): Anthropic {
  // Reads ANTHROPIC_API_KEY (or ANTHROPIC_AUTH_TOKEN) from the environment.
  return (client ??= new Anthropic({ timeout: 120_000, maxRetries: 2 }));
}

export function claudeAvailable(): boolean {
  return env.anthropic.configured;
}

export type Generated<T> = { value: T; by: "claude" | "offline" };

type Content = string | Anthropic.Beta.BetaContentBlockParam[];

type GenerateOptions<Schema extends z.ZodType> = {
  /** Short name for logs, such as "ideas" or "script". */
  label: string;
  schema: Schema;
  system: string;
  prompt: Content;
  effort?: "low" | "medium" | "high";
  maxTokens?: number;
};

/**
 * Asks Claude for an object matching `schema`. Returns null when Claude is not
 * configured or the call fails for any reason, and the caller falls back to
 * its built-in writer, so a missing key or an outage never blocks the product.
 */
export async function generateObject<Schema extends z.ZodType>(
  options: GenerateOptions<Schema>,
): Promise<z.infer<Schema> | null> {
  if (!claudeAvailable()) return null;
  try {
    const response = await anthropic().beta.messages.parse({
      model: env.anthropic.model,
      max_tokens: options.maxTokens ?? 16000,
      // If a safety classifier declines the request, retry it on the fallback
      // model Anthropic recommends instead of returning the refusal.
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      system: options.system,
      messages: [{ role: "user", content: options.prompt }],
      output_config: {
        effort: options.effort ?? "medium",
        format: betaZodOutputFormat(options.schema),
      },
    });
    if (response.stop_reason === "refusal") {
      console.warn(`[ai] ${options.label}: Claude declined the request. Using the built-in writer.`);
      return null;
    }
    if (response.stop_reason === "max_tokens") {
      console.warn(`[ai] ${options.label}: the response was cut off. Using the built-in writer.`);
      return null;
    }
    return response.parsed_output ?? null;
  } catch (error) {
    if (error instanceof Anthropic.AuthenticationError) {
      console.warn(`[ai] ${options.label}: the Anthropic API key was rejected.`);
    } else if (error instanceof Anthropic.RateLimitError) {
      console.warn(`[ai] ${options.label}: rate limited by the Anthropic API.`);
    } else if (error instanceof Anthropic.APIError) {
      console.warn(`[ai] ${options.label}: Anthropic API error ${error.status}: ${error.message}`);
    } else {
      console.warn(`[ai] ${options.label}: ${error instanceof Error ? error.message : String(error)}`);
    }
    return null;
  }
}

/** One base64 JPEG as an image block, for prompts that look at footage. */
export function jpegBlock(base64: string): Anthropic.Beta.BetaContentBlockParam {
  return { type: "image", source: { type: "base64", media_type: "image/jpeg", data: base64 } };
}

export function textBlock(text: string): Anthropic.Beta.BetaContentBlockParam {
  return { type: "text", text };
}
