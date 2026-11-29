import "server-only";
import { z } from "zod";
import { classifyHook } from "@/lib/instagram/personas";
import { newId } from "@/lib/ids";
import { truncate } from "@/lib/utils";
import {
  FACELESS_LABELS,
  FORMAT_LABELS,
  HOOK_TYPES,
  HOOK_TYPE_LABELS,
  REEL_FORMATS,
  type FacelessFormat,
  type HookType,
  type ProfileAnswers,
  type ReelFormat,
  type Script,
} from "@/types/domain";
import { generateObject, type Generated } from "./client";

// Every writer here has two paths: Claude when a key is configured, and a
// plain template otherwise. The templates are deliberately modest. They keep
// the product usable offline; they are not meant to match Claude's writing.

const SYSTEM = [
  "You write for a short-form video tool used by one creator at a time.",
  "Everything you write is either spoken on camera by the creator or read by them in the app, so use plain, concrete words and the creator's own voice.",
  "No hashtags, emoji or stage directions unless a field asks for them. Never invent statistics, results or personal stories the creator has not given you.",
].join(" ");

export type ProfileContext = {
  niche: string;
  audience: string;
  feeling: string;
  voice: string;
  topics: string[];
  formats: ReelFormat[];
  hookStyles: string[];
  avoidWords: string[];
  learnings: string[];
};

function profileBlock(profile: ProfileContext): string {
  return [
    "CREATOR PROFILE",
    `Niche: ${profile.niche}`,
    `Audience: ${profile.audience}`,
    `They should feel: ${profile.feeling}`,
    `Voice: ${profile.voice}`,
    `Recurring topics: ${profile.topics.join(", ") || "none yet"}`,
    `Formats they like: ${profile.formats.map((format) => FORMAT_LABELS[format]).join(", ") || "any"}`,
    `Hook styles that have worked: ${profile.hookStyles.join("; ") || "unknown"}`,
    `Words to avoid: ${profile.avoidWords.join(", ") || "none"}`,
    profile.learnings.length
      ? `What past tests and feedback have shown:\n${profile.learnings.map((line) => `- ${line}`).join("\n")}`
      : "",
  ]
    .filter(Boolean)
    .join("\n");
}

function firstSentence(text: string): string {
  const firstLine = text.replace(/#\w+/g, "").trim().split(/\n/)[0] ?? "";
  const cleaned = firstLine.replace(/\s+/g, " ").trim();
  return (cleaned.split(/(?<=[.?!])\s/)[0] ?? cleaned).trim();
}

function lowerFirst(text: string): string {
  // Leave "I" and acronyms such as "AI" alone.
  if (!text || /^(I\b|[A-Z]{2,})/.test(text)) return text;
  return text[0].toLowerCase() + text.slice(1);
}

function stripEnd(text: string): string {
  return text.replace(/[.?!]+$/, "");
}

// ---------------------------------------------------------------------------
// Creator profile
// ---------------------------------------------------------------------------

export type ProfileDraft = {
  voice: string;
  topics: string[];
  formats: ReelFormat[];
  hookStyles: string[];
  avoidWords: string[];
};

export type ProfileReel = {
  caption: string;
  transcript: string | null;
  views: number;
  multiple: number;
  topic: string | null;
  hookType: HookType | null;
  format: ReelFormat | null;
};

const profileSchema = z.object({
  voice: z
    .string()
    .describe("Three to five sentences describing how this creator talks, written to them as 'you'."),
  topics: z.array(z.string()).describe("Four to eight recurring topics, two or three words each."),
  formats: z.array(z.enum(REEL_FORMATS)).describe("The formats this creator makes or wants to make."),
  hookStyles: z
    .array(z.string())
    .describe("Three to five hook styles that have worked for them, each with a short example from their own reels."),
  avoidWords: z.array(z.string()).describe("Words and phrases that would sound wrong coming from this creator."),
});

export async function writeProfile(input: {
  answers: ProfileAnswers;
  reels: ProfileReel[];
  competitors: string[];
}): Promise<Generated<ProfileDraft>> {
  const ranked = [...input.reels].sort((a, b) => b.multiple - a.multiple);
  const show = (reel: ProfileReel) =>
    `- ${reel.multiple.toFixed(1)}x median, ${reel.views} views: ${truncate(reel.transcript ?? reel.caption, 280)}`;

  const generated = await generateObject({
    label: "profile",
    schema: profileSchema,
    system: SYSTEM,
    prompt: [
      "Build this creator's profile from their answers and their last reels. The creator will read and edit it, so it has to be true to the evidence and in plain words.",
      "",
      "THEIR ANSWERS",
      `Niche: ${input.answers.niche}`,
      `Audience: ${input.answers.audience}`,
      `What they want the audience to feel: ${input.answers.feeling}`,
      `Formats they like to make: ${input.answers.formats.map((format) => FORMAT_LABELS[format]).join(", ")}`,
      `How often they post: ${input.answers.cadence}`,
      `Accounts they watch: ${input.competitors.map((name) => `@${name}`).join(", ") || "none given"}`,
      "",
      "THEIR BEST REELS",
      ...ranked.slice(0, 12).map(show),
      "",
      "THEIR WEAKEST REELS",
      ...ranked.slice(-6).map(show),
    ].join("\n"),
  });
  if (generated) {
    return {
      by: "claude",
      value: {
        ...generated,
        formats: generated.formats.length ? generated.formats : input.answers.formats,
      },
    };
  }

  // Offline: describe what the numbers show.
  const byHook = new Map<HookType, ProfileReel[]>();
  const byTopic = new Map<string, number[]>();
  for (const reel of input.reels) {
    if (reel.hookType) byHook.set(reel.hookType, [...(byHook.get(reel.hookType) ?? []), reel]);
    if (reel.topic) byTopic.set(reel.topic, [...(byTopic.get(reel.topic) ?? []), reel.multiple]);
  }
  const average = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / Math.max(1, values.length);
  const hookRanking = [...byHook.entries()]
    .map(([type, reels]) => ({ type, reels, score: average(reels.map((reel) => reel.multiple)) }))
    .sort((a, b) => b.score - a.score);
  const topics = [...byTopic.entries()]
    .sort((a, b) => average(b[1]) * Math.sqrt(b[1].length) - average(a[1]) * Math.sqrt(a[1].length))
    .map(([topic]) => topic)
    .slice(0, 6);
  const best = hookRanking[0];

  return {
    by: "offline",
    value: {
      voice: [
        `You talk to ${lowerFirst(stripEnd(input.answers.audience))} about ${lowerFirst(stripEnd(input.answers.niche))}.`,
        "You get to the point in the first line and make one clear point per reel.",
        best
          ? `Your ${HOOK_TYPE_LABELS[best.type].toLowerCase()} hooks do best, at about ${best.score.toFixed(1)}x your median.`
          : "",
        `People should leave feeling ${lowerFirst(stripEnd(input.answers.feeling))}.`,
      ]
        .filter(Boolean)
        .join(" "),
      topics: topics.length ? topics : [truncate(input.answers.niche, 40)],
      formats: input.answers.formats,
      hookStyles: hookRanking.slice(0, 4).map((entry) => {
        const example = [...entry.reels].sort((a, b) => b.multiple - a.multiple)[0];
        return `${HOOK_TYPE_LABELS[entry.type]} hooks, like "${firstSentence(example.caption)}"`;
      }),
      avoidWords: ["game-changer", "hack", "secret", "unlock", "guru"],
    },
  };
}

// ---------------------------------------------------------------------------
// Labels for imported reels
// ---------------------------------------------------------------------------

export type ReelLabel = { topic: string; format: ReelFormat; hookType: HookType };

const labelsSchema = z.object({
  reels: z.array(
    z.object({
      index: z.number().describe("The number of the reel in the list you were given."),
      topic: z.string().describe("Two or three words. Reuse the same wording for reels on the same topic."),
      format: z.enum(REEL_FORMATS),
      hookType: z.enum(HOOK_TYPES),
    }),
  ),
});

/** Labels each reel with a topic, a format and how it opens, so the library can be filtered. */
export async function labelReels(reels: Array<{ caption: string; transcript: string | null }>): Promise<ReelLabel[]> {
  const fallback = reels.map((reel): ReelLabel => {
    const hookType = classifyHook(reel.transcript ?? reel.caption);
    const tag = /#([a-z][a-z0-9]+)/i.exec(reel.caption)?.[1];
    return {
      topic: tag ? tag.replace(/([a-z])([A-Z])/g, "$1 $2") : "General",
      format: hookType === "number" ? "list" : hookType === "story" ? "story" : "talking_head",
      hookType,
    };
  });
  if (reels.length === 0) return fallback;

  const generated = await generateObject({
    label: "reel labels",
    schema: labelsSchema,
    system: SYSTEM,
    effort: "low",
    prompt: [
      "Label each of these reels. Keep the set of topics small (around six for the whole list) so they group well.",
      "",
      ...reels.map((reel, index) => `${index}. ${truncate(reel.transcript ?? reel.caption, 240)}`),
    ].join("\n"),
  });
  if (!generated) return fallback;
  const labels = [...fallback];
  for (const entry of generated.reels) {
    if (Number.isInteger(entry.index) && entry.index >= 0 && entry.index < labels.length) {
      labels[entry.index] = { topic: entry.topic, format: entry.format, hookType: entry.hookType };
    }
  }
  return labels;
}

// ---------------------------------------------------------------------------
// Daily ideas
// ---------------------------------------------------------------------------

export type IdeaSource = {
  id: string;
  username: string;
  caption: string;
  views: number;
  outlierScore: number;
};

export type IdeaDraft = {
  title: string;
  angle: string;
  why: string;
  topic: string;
  format: ReelFormat;
  hooks: string[];
  sourcePostIds: string[];
};

const ideasSchema = z.object({
  ideas: z.array(
    z.object({
      title: z.string().describe("A short working title, under ten words."),
      angle: z.string().describe("One sentence: how this creator would do it, in their niche and voice."),
      why: z
        .string()
        .describe("One or two sentences on the pattern behind the source post: why it is overperforming."),
      topic: z.string().describe("Two or three words. Prefer one of the creator's recurring topics."),
      format: z.enum(REEL_FORMATS),
      hooks: z.array(z.string()).describe("Exactly three opening lines the creator could say, each under fourteen words."),
      sourcePostIds: z.array(z.string()).describe("The ids of the one to three source posts this idea is built on."),
    }),
  ),
});

const WHY: Record<HookType, string> = {
  question: "It opens with a question the viewer wants answered, so they stay for the answer.",
  number: "A numbered list tells people exactly how long they need to stay, and each item is a reason to keep watching.",
  contrarian: "It tells people to stop doing something they do every day, which makes them argue with it or share it.",
  story: "A personal result with a number in it. People watch to find out how it happened.",
  how_to: "It promises one specific outcome and a short path to it.",
  bold_claim: "One strong claim in the first second, then the proof.",
};

export async function writeIdeas(input: {
  profile: ProfileContext;
  sources: IdeaSource[];
  avoidTitles: string[];
  dismissed: Array<{ title: string; reason: string | null }>;
  winningTopics: string[];
  count: number;
}): Promise<Generated<IdeaDraft[]>> {
  const validIds = new Set(input.sources.map((source) => source.id));
  const generated = await generateObject({
    label: "ideas",
    schema: ideasSchema,
    system: SYSTEM,
    effort: "high",
    prompt: [
      `Suggest ${input.count} reels this creator could film today.`,
      "Each one is built on competitor posts that are overperforming right now. Cluster those posts into topics and angles and work out why they travelled. Do not copy a post: give the pattern, then how this creator would do it for their own audience.",
      "Lean towards topics that have won tests before, and stay away from anything like the ideas they dismissed.",
      "",
      profileBlock(input.profile),
      "",
      "OVERPERFORMING POSTS FROM TRACKED ACCOUNTS (score = views divided by that account's median)",
      ...input.sources.map(
        (source) =>
          `- id ${source.id} | @${source.username} | ${source.outlierScore.toFixed(1)}x | ${source.views} views | ${truncate(source.caption.replace(/\s+/g, " "), 260)}`,
      ),
      "",
      `Topics that have won tests for this creator: ${input.winningTopics.join(", ") || "none yet"}`,
      `Ideas already shown recently (do not repeat): ${input.avoidTitles.join("; ") || "none"}`,
      `Ideas they dismissed: ${
        input.dismissed.map((idea) => `${idea.title} (${idea.reason ?? "no reason given"})`).join("; ") || "none"
      }`,
    ].join("\n"),
  });
  if (generated?.ideas.length) {
    return {
      by: "claude",
      value: generated.ideas.slice(0, input.count).map((idea) => ({
        ...idea,
        hooks: idea.hooks.slice(0, 3),
        sourcePostIds: idea.sourcePostIds.filter((id) => validIds.has(id)).slice(0, 3),
      })),
    };
  }

  // Offline: one idea per top outlier, one per account where possible.
  const used = new Set<string>();
  const seenAccounts = new Set<string>();
  const drafts: IdeaDraft[] = [];
  const ranked = [...input.sources].sort((a, b) => b.outlierScore - a.outlierScore);
  for (const pass of [0, 1]) {
    for (const source of ranked) {
      if (drafts.length >= input.count) break;
      const line = firstSentence(source.caption);
      if (used.has(line) || (pass === 0 && seenAccounts.has(source.username))) continue;
      if (input.avoidTitles.some((title) => title.includes(stripEnd(line)))) continue;
      used.add(line);
      seenAccounts.add(source.username);
      const hookType = classifyHook(line);
      const topic =
        input.profile.topics.find((candidate) =>
          candidate
            .toLowerCase()
            .split(/\s+/)
            .some((word) => word.length > 3 && source.caption.toLowerCase().includes(word)),
        ) ??
        input.profile.topics[drafts.length % Math.max(1, input.profile.topics.length)] ??
        "Your niche";
      const subject = topic.toLowerCase();
      const titles: Record<HookType, string> = {
        question: `Your answer to "${stripEnd(line)}?"`,
        number: `Your own list: ${lowerFirst(stripEnd(line))}`,
        contrarian: `Your take on "${stripEnd(line)}"`,
        story: `Your version of "${stripEnd(line)}"`,
        how_to: `${stripEnd(line)}, the way you do it`,
        bold_claim: `Agree or disagree: ${lowerFirst(stripEnd(line))}`,
      };
      const preferred = input.profile.formats;
      const natural: ReelFormat = hookType === "number" ? "list" : hookType === "story" ? "story" : "talking_head";
      drafts.push({
        title: truncate(titles[hookType], 90),
        angle: `@${source.username} posted this and it is running at ${source.outlierScore.toFixed(1)}x their usual views. Make the same promise to ${lowerFirst(stripEnd(input.profile.audience))}, with an example from your own work.`,
        why: WHY[hookType],
        topic,
        format: preferred.includes(natural) || preferred.length === 0 ? natural : preferred[0],
        hooks: [
          `Why does nobody talk about ${subject} like this?`,
          `Here is what I got wrong about ${subject}.`,
          `3 things about ${subject} I wish someone had told me.`,
        ],
        sourcePostIds: [source.id],
      });
    }
  }
  return { by: "offline", value: drafts };
}

// ---------------------------------------------------------------------------
// Scripts and shot lists
// ---------------------------------------------------------------------------

export type BrollSuggestion = { description: string; seconds: number };
export type ScriptDraft = { script: Script; broll: Record<string, BrollSuggestion[]> };

const scriptSchema = z.object({
  hooks: z
    .array(z.object({ text: z.string(), type: z.enum(HOOK_TYPES) }))
    .describe("Three to five different opening lines. Each is said in under three seconds and they must be different kinds of hook."),
  beats: z
    .array(
      z.object({
        text: z.string().describe("One short spoken block, one to three sentences."),
        broll: z
          .array(
            z.object({
              description: z.string().describe("A plain description of a shot, such as 'hands typing on laptop'."),
              seconds: z.number().describe("Target length in seconds, between 1.5 and 4."),
            }),
          )
          .describe("One to three B-roll shots that could cover this beat."),
      }),
    )
    .describe("Three to six beats. Together they take 25 to 45 seconds to say."),
  cta: z.string().describe("One closing line asking for one thing."),
  headlines: z.array(z.string()).describe("Two or three wordings of the core claim for on-screen text, six words or fewer."),
  captionShort: z.string().describe("A one-line post caption."),
  captionLong: z
    .string()
    .describe("A three to five line post caption that adds something the video does not say. Up to three hashtags at the end."),
});

export type ScriptBrief = {
  title: string;
  angle: string;
  why: string;
  topic: string;
  format: ReelFormat;
  hooks: string[];
};

function id(prefix: string): string {
  return newId(prefix, 6).replace("_", "");
}

function offlineBeats(brief: ScriptBrief): string[] {
  const subject = brief.topic.toLowerCase();
  if (brief.format === "list") {
    return [
      `First: pick one thing about ${subject} and do only that this week.`,
      "Second: make it smaller than feels reasonable, so you can finish it today.",
      "Third: show someone the result before you think it's ready.",
      "Do those three and you'll be ahead of almost everyone still planning.",
    ];
  }
  if (brief.format === "story") {
    return [
      `A while back I was getting ${subject} wrong, and I didn't know it.`,
      "I kept adding more, and nothing changed.",
      "What worked was cutting it down to one thing I could repeat every week.",
      "It took a month before I saw a difference. After that it didn't stop.",
    ];
  }
  return [
    `Most people overthink ${subject}. I did too.`,
    "The fix is simple: choose the smallest version you can finish this week.",
    "Small and finished beats big and stuck, every time.",
    "Do that for a month and compare where you are.",
  ];
}

const OFFLINE_BROLL: BrollSuggestion[] = [
  { description: "Hands typing on a laptop", seconds: 2 },
  { description: "Close-up of a notebook with a short list", seconds: 2.5 },
  { description: "Walking shot from behind, outside", seconds: 3 },
  { description: "Phone screen being scrolled, over the shoulder", seconds: 2 },
  { description: "Coffee being poured at a desk", seconds: 2 },
  { description: "Wide shot of the workspace", seconds: 3 },
];

export async function writeScript(input: {
  profile: ProfileContext;
  brief: ScriptBrief;
  voiceSamples: string[];
}): Promise<Generated<ScriptDraft>> {
  const generated = await generateObject({
    label: "script",
    schema: scriptSchema,
    system: SYSTEM,
    effort: "high",
    prompt: [
      "Write the script for this reel. The creator reads it aloud to camera, so write for the ear: short sentences, their vocabulary, one idea per beat.",
      "The hooks are tested against each other, so make them truly different openings to the same video. Each one has to lead into the first beat without changes.",
      "",
      profileBlock(input.profile),
      "",
      "THE IDEA",
      `Title: ${input.brief.title}`,
      `Angle: ${input.brief.angle}`,
      `Why it should work: ${input.brief.why}`,
      `Format: ${FORMAT_LABELS[input.brief.format]}`,
      `Hook ideas so far: ${input.brief.hooks.join(" | ") || "none"}`,
      "",
      input.voiceSamples.length
        ? `HOW THEY SOUND (transcripts of their own reels)\n${input.voiceSamples.map((sample) => `- ${truncate(sample, 420)}`).join("\n")}`
        : "",
    ].join("\n"),
  });

  const source = generated ?? {
    hooks: [...input.brief.hooks, `Let's talk about ${input.brief.topic.toLowerCase()}.`]
      .filter(Boolean)
      .slice(0, 4)
      .map((text) => ({ text, type: classifyHook(text) })),
    beats: offlineBeats(input.brief).map((text, index) => ({
      text,
      broll: [OFFLINE_BROLL[index % OFFLINE_BROLL.length], OFFLINE_BROLL[(index + 3) % OFFLINE_BROLL.length]].slice(
        0,
        index === 0 ? 1 : 2,
      ),
    })),
    cta: "Follow for one of these every day.",
    headlines: [truncate(stripEnd(input.brief.title), 38), `The truth about ${input.brief.topic.toLowerCase()}`],
    captionShort: stripEnd(input.brief.title),
    captionLong: `${stripEnd(input.brief.title)}.\n\n${input.brief.why}\n\nSave this for the next time you need it.`,
  };

  const hooks = source.hooks.slice(0, 5).map((hook) => ({ id: id("h"), text: hook.text.trim(), type: hook.type }));
  const beats = source.beats.slice(0, 6).map((beat) => ({ id: id("b"), text: beat.text.trim(), broll: beat.broll }));
  const broll: Record<string, BrollSuggestion[]> = {};
  for (const beat of beats) {
    broll[beat.id] = beat.broll.slice(0, 3).map((shot) => ({
      description: shot.description.trim(),
      seconds: Math.min(4, Math.max(1.5, Number(shot.seconds) || 2)),
    }));
  }
  return {
    by: generated ? "claude" : "offline",
    value: {
      script: {
        hooks,
        beats: beats.map((beat) => ({ id: beat.id, text: beat.text })),
        cta: source.cta.trim(),
        headlines: source.headlines.slice(0, 3).map((line) => line.trim()).filter(Boolean),
        captionShort: source.captionShort.trim(),
        captionLong: source.captionLong.trim(),
      },
      broll,
    },
  };
}

const rewriteSchema = z.object({ text: z.string().describe("The rewritten block, ready to read aloud.") });

/** Rewrites one beat on request: "shorter", "punchier", "more personal", or anything the creator types. */
export async function rewriteBeat(input: {
  profile: ProfileContext;
  script: Script;
  target: string;
  instruction: string;
}): Promise<Generated<string>> {
  const generated = await generateObject({
    label: "rewrite",
    schema: rewriteSchema,
    system: SYSTEM,
    effort: "low",
    maxTokens: 2000,
    prompt: [
      `Rewrite one block of this script. The creator asked for it to be: ${input.instruction}.`,
      "Keep its job in the script and make sure it still follows from the block before it. Return only that block.",
      "",
      profileBlock(input.profile),
      "",
      "THE WHOLE SCRIPT",
      `Hooks: ${input.script.hooks.map((hook) => hook.text).join(" | ")}`,
      ...input.script.beats.map((beat, index) => `Beat ${index + 1}: ${beat.text}`),
      `Call to action: ${input.script.cta}`,
      "",
      `THE BLOCK TO REWRITE\n${input.target}`,
    ].join("\n"),
  });
  if (generated?.text.trim()) return { by: "claude", value: generated.text.trim() };

  const instruction = input.instruction.toLowerCase();
  const sentences = input.target.split(/(?<=[.?!])\s+/).filter(Boolean);
  const trimmed = (text: string) =>
    text
      .replace(/\b(really|just|actually|basically|very|simply|kind of|sort of|I think|in order)\b\s*/gi, "")
      .replace(/\s+/g, " ")
      .replace(/^\w/, (letter) => letter.toUpperCase())
      .trim();
  if (instruction.includes("short")) {
    return { by: "offline", value: trimmed(sentences.slice(0, Math.max(1, Math.ceil(sentences.length / 2))).join(" ")) };
  }
  if (instruction.includes("personal")) {
    return { by: "offline", value: `Honestly, this one took me a while to learn. ${trimmed(input.target)}` };
  }
  return {
    by: "offline",
    value: sentences
      .map((sentence) => trimmed(sentence).replace(/,\s+(and|but|so)\s+/i, ". ").replace(/\.\s+(\w)/g, (_m, letter: string) => `. ${letter.toUpperCase()}`))
      .join(" "),
  };
}

// ---------------------------------------------------------------------------
// Faceless reels
// ---------------------------------------------------------------------------

export type FacelessDraft = {
  title: string;
  topic: string;
  /** Each entry is one wording: the lines that appear on screen, in order. */
  wordings: string[][];
  brollQuery: string;
  captionShort: string;
  captionLong: string;
};

const facelessSchema = z.object({
  title: z.string().describe("A short working title."),
  topic: z.string().describe("Two or three words."),
  wordings: z
    .array(z.array(z.string()))
    .describe("Three different wordings to test. Each wording is the on-screen lines in order: one line for POV and quotes, up to four short lines for a list."),
  brollQuery: z.string().describe("Two to four words describing the kind of background clip that fits."),
  captionShort: z.string(),
  captionLong: z.string(),
});

export async function writeFaceless(input: {
  profile: ProfileContext;
  format: FacelessFormat;
  ideaTitles: string[];
  ownLines: string[];
  avoidTitles: string[];
  seed: number;
}): Promise<Generated<FacelessDraft>> {
  const generated = await generateObject({
    label: "faceless",
    schema: facelessSchema,
    system: SYSTEM,
    prompt: [
      `Write a faceless reel in the "${FACELESS_LABELS[input.format]}" format: a background clip, a little on-screen text, and a trending track. Nobody speaks.`,
      input.format === "text_over_broll"
        ? "Text over B-roll is one line or a short list on screen, like '3 things I'd tell my 18 year old self'."
        : input.format === "pov"
          ? "POV is a single relatable line that starts with 'POV:' over a matching clip."
          : "Quote or claim is one bold statement in the creator's own words. Prefer adapting a line from their past scripts below.",
      "The text has to be readable in under four seconds per line.",
      "",
      profileBlock(input.profile),
      "",
      `Today's ideas, for subject matter: ${input.ideaTitles.join("; ") || "none"}`,
      `Lines from their own past reels: ${input.ownLines.map((line) => `"${line}"`).join("; ") || "none"}`,
      `Already made recently (do not repeat): ${input.avoidTitles.join("; ") || "none"}`,
    ].join("\n"),
  });
  if (generated?.wordings.length) {
    return {
      by: "claude",
      value: {
        ...generated,
        wordings: generated.wordings
          .map((lines) => lines.map((line) => line.trim()).filter(Boolean).slice(0, 4))
          .filter((lines) => lines.length > 0)
          .slice(0, 3),
      },
    };
  }

  const topics = input.profile.topics.length ? input.profile.topics : ["your craft"];
  const topic = topics[input.seed % topics.length];
  const subject = topic.toLowerCase();
  const own = input.ownLines[input.seed % Math.max(1, input.ownLines.length)];
  const drafts: Record<FacelessFormat, FacelessDraft> = {
    text_over_broll: {
      title: `3 things about ${subject}`,
      topic,
      wordings: [
        [`3 things I'd tell my younger self about ${subject}`, "Start smaller", "Finish it", "Show someone"],
        [`What nobody tells you about ${subject}`, "It's slow at first", "Then it compounds", "Don't stop at week three"],
        [`If you're starting ${subject} today`, "Pick one thing", "Do it every week", "Ignore the rest"],
      ],
      brollQuery: `${subject} workspace`,
      captionShort: `Three things about ${subject}.`,
      captionLong: `Three things I wish I'd known about ${subject}.\n\nWhich one do you need to hear today?`,
    },
    pov: {
      title: `POV: ${subject} finally clicks`,
      topic,
      wordings: [
        [`POV: ${subject} finally clicks`],
        [`POV: you stopped overthinking ${subject}`],
        [`POV: it's week four and ${subject} is getting easier`],
      ],
      brollQuery: `${subject} calm morning`,
      captionShort: "That week when it starts working.",
      captionLong: `That week when it starts working.\n\nIf you're in week one of ${subject}, keep going.`,
    },
    quote: {
      title: own ? truncate(stripEnd(own), 60) : `A claim about ${subject}`,
      topic,
      wordings: own
        ? [[stripEnd(own)], [`${stripEnd(own)}. Every time.`], [`Read this twice: ${lowerFirst(stripEnd(own))}`]]
        : [
            [`Small and finished beats big and stuck`],
            [`You don't need more time for ${subject}. You need a smaller plan`],
            [`Consistency beats talent at ${subject}`],
          ],
      brollQuery: `${subject} close up`,
      captionShort: "Say it louder.",
      captionLong: `Say it louder.\n\nSend this to someone who's working on ${subject}.`,
    },
  };
  return { by: "offline", value: drafts[input.format] };
}

/** Short reusable lines from a creator's own reels, for quote-style faceless posts. */
export function quotableLines(transcripts: string[]): string[] {
  const lines: string[] = [];
  for (const transcript of transcripts) {
    const line = firstSentence(transcript);
    if (line.length >= 18 && line.length <= 70 && !line.includes("part ")) lines.push(line);
  }
  return [...new Set(lines)].slice(0, 12);
}
