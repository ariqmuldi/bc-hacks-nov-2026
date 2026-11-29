import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Business, Program } from "@/lib/db/schema";
import { MESSAGE_MAX_LENGTH } from "@/lib/domain/message-text";
import { COPY_GOALS, TEMPLATE_DETAIL_MAX_LENGTH, writeMessageVariants } from "./assistant";

// The built-in templates don't read either of these.
const business = {} as Business;
const program = {} as Program;

describe("template drafts", () => {
  beforeEach(() => {
    vi.stubEnv("ANTHROPIC_API_KEY", "");
    vi.stubEnv("ANTHROPIC_AUTH_TOKEN", "");
  });
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  const long = "Our gingerbread latte is back on the menu until December 24, with oat milk and house syrup if you like it";

  it("keeps every draft within the lock screen limit, cutting the detail between words", async () => {
    for (const goal of COPY_GOALS) {
      const { variants } = await writeMessageVariants(business, program, { goal, details: long });
      for (const variant of variants) expect(variant.length).toBeLessThanOrEqual(MESSAGE_MAX_LENGTH);
    }
    const { variants } = await writeMessageVariants(business, program, { goal: "announcement", details: long });
    expect(variants[0]).toBe("Our gingerbread latte is back on the menu until December 24, with oat milk and house. Come try it this week.");
  });

  it("leaves a detail that fits the field untouched", async () => {
    const details = "x".repeat(TEMPLATE_DETAIL_MAX_LENGTH);
    const { variants } = await writeMessageVariants(business, program, { goal: "announcement", details });
    for (const variant of variants) expect(variant).toContain(details.slice(1));
  });
});
