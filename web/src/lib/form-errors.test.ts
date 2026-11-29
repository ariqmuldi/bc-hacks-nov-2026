import { describe, expect, it } from "vitest";
import { z } from "zod";
import { parseProfileForm } from "@/lib/services/setup-forms";
import { FRIENDLY_ERRORS } from "./form-errors";

const schema = z.object({ goal: z.enum(["a", "b"]), name: z.string().min(2, "Enter a name.") });

describe("FRIENDLY_ERRORS", () => {
  it("replaces Zod's own wording and keeps ours", () => {
    const parsed = schema.safeParse({ goal: "zzz", name: "" }, FRIENDLY_ERRORS);
    expect(parsed.error?.issues.map((issue) => issue.message)).toEqual([
      "Something went wrong with that choice. Pick an option and try again.",
      "Enter a name.",
    ]);
  });

  it("keeps the profile form's category message", () => {
    const parsed = parseProfileForm(() => "zzz");
    expect(parsed.ok).toBe(false);
    expect(JSON.stringify(parsed)).toContain("Pick a category.");
    expect(JSON.stringify(parsed)).not.toContain("Invalid");
  });
});
