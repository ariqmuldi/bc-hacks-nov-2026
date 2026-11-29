import "server-only";
import { z } from "zod";
import type { EditorDecisions } from "@/lib/engine/planner";
import type { Script } from "@/types/domain";
import { generateObject, jpegBlock, textBlock } from "./client";

const SYSTEM =
  "You are a short-form video editor. You make the editorial calls on a reel and a program turns them into exact cuts, so answer with decisions, not timecodes.";

const decisionsSchema = z.object({
  tightKeep: z
    .array(z.string())
    .describe("Ids of the beats to keep in the tight cut, in script order. Leave empty if no tight cut is being made."),
  coldOpenAssetId: z
    .string()
    .describe("Id of the B-roll clip that makes the strongest first second, or an empty string if there is no B-roll."),
  notes: z
    .array(z.object({ ordinal: z.number(), note: z.string() }))
    .describe("For each variant, one sentence on what it tests and why it might win."),
});

/**
 * The editor's pass over a planned test: which beats survive the tight cut,
 * which B-roll shot opens the cold open, and a note per variant. Returns null
 * without Claude, and the planner uses its own rules.
 */
export async function editorPass(input: {
  title: string;
  script: Script;
  beats: Array<{ id: string; seconds: number }>;
  hookSeconds: number;
  broll: Array<{ assetId: string; description: string; seconds: number }>;
  variants: Array<{ ordinal: number; label: string }>;
  needsTight: boolean;
}): Promise<EditorDecisions | null> {
  const lengthOf = new Map(input.beats.map((beat) => [beat.id, beat.seconds]));
  const generated = await generateObject({
    label: "editor",
    schema: decisionsSchema,
    system: SYSTEM,
    prompt: [
      `Reel: ${input.title}`,
      "",
      "SCRIPT AS FILMED",
      `Hooks: ${input.script.hooks.map((hook) => hook.text).join(" | ")} (about ${input.hookSeconds.toFixed(1)}s)`,
      ...input.script.beats
        .filter((beat) => lengthOf.has(beat.id))
        .map((beat) => `Beat id ${beat.id} (${(lengthOf.get(beat.id) ?? 0).toFixed(1)}s): ${beat.text}`),
      `Closing line: ${input.script.cta}`,
      "",
      input.needsTight
        ? `TIGHT CUT: choose the beats to keep so the hook plus those beats run under 19.5 seconds and the reel still makes sense. The first beat must stay, because the hook has to pay off.`
        : "No tight cut is being made for this reel.",
      "",
      "B-ROLL AVAILABLE",
      ...(input.broll.length
        ? input.broll.map((clip) => `Clip id ${clip.assetId} (${clip.seconds.toFixed(1)}s): ${clip.description}`)
        : ["None."]),
      "",
      "VARIANTS IN THIS TEST",
      ...input.variants.map((variant) => `${variant.ordinal}. ${variant.label}`),
    ].join("\n"),
  });
  if (!generated) return null;
  return {
    tightKeep: generated.tightKeep,
    coldOpenAssetId: generated.coldOpenAssetId || undefined,
    notes: Object.fromEntries(generated.notes.map((entry) => [entry.ordinal, entry.note.trim()])),
  };
}

const footageSchema = z.object({
  clips: z.array(
    z.object({
      index: z.number().describe("The number of the clip, as given."),
      description: z.string().describe("What the clip shows, in under ten words."),
      shotId: z.string().describe("Id of the shot it fits best, or an empty string if it fits none of them."),
    }),
  ),
});

/** Looks at one frame from each silent clip, describes it, and matches it to the B-roll shot list. */
export async function matchFootage(input: {
  clips: Array<{ filename: string; jpegBase64: string }>;
  shots: Array<{ id: string; description: string }>;
}): Promise<Array<{ description: string; shotId: string | null }> | null> {
  if (input.clips.length === 0) return [];
  const validShots = new Set(input.shots.map((shot) => shot.id));
  const generated = await generateObject({
    label: "footage match",
    schema: footageSchema,
    system: SYSTEM,
    effort: "low",
    prompt: [
      textBlock(
        [
          "Here is one frame from each B-roll clip a creator uploaded. Describe each clip, and match it to the shot on the list it was filmed for.",
          "A shot can take more than one clip. Only match when the frame clearly fits.",
          "",
          "SHOT LIST",
          ...input.shots.map((shot) => `Shot id ${shot.id}: ${shot.description}`),
        ].join("\n"),
      ),
      ...input.clips.flatMap((clip, index) => [textBlock(`Clip ${index} (${clip.filename}):`), jpegBlock(clip.jpegBase64)]),
    ],
  });
  if (!generated) return null;
  const result = input.clips.map(() => ({ description: "", shotId: null as string | null }));
  for (const entry of generated.clips) {
    if (!Number.isInteger(entry.index) || entry.index < 0 || entry.index >= result.length) continue;
    result[entry.index] = {
      description: entry.description.trim(),
      shotId: validShots.has(entry.shotId) ? entry.shotId : null,
    };
  }
  return result;
}
