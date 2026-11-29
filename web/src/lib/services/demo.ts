import "server-only";
import { and, eq, inArray } from "drizzle-orm";
import { claudeAvailable } from "@/lib/ai/client";
import { normalizeEmail } from "@/lib/auth/accounts";
import { db, ensureDatabase } from "@/lib/db";
import {
  creatorProfiles,
  creators,
  ideas,
  jobs,
  metricSnapshots,
  notifications,
  projects,
  reels,
  tests,
  trialPosts,
  variants,
  type Creator,
} from "@/lib/db/schema";
import { buildVariantMatrix } from "@/lib/engine/axes";
import { CANVAS } from "@/lib/engine/planner";
import { env } from "@/lib/env";
import { newId } from "@/lib/ids";
import { simulatedUserId } from "@/lib/instagram";
import { personaByKey, type PersonaPost } from "@/lib/instagram/personas";
import { enqueue } from "@/lib/jobs/queue";
import { sampleBackdrop } from "@/lib/media/frames";
import { writeFile } from "@/lib/storage";
import { dayKey, truncate } from "@/lib/utils";
import {
  DEFAULT_SETTINGS,
  type CutPlan,
  type HookType,
  type ReelFormat,
  type Script,
  type VariantAxes,
} from "@/types/domain";
import { addSampleFootage, ingestProject } from "./assets";
import { addCompetitors, outlierFeed, refreshCompetitors } from "./competitors";
import { generateIdeas } from "./ideas";
import { notify } from "./notifications";
import { importReels } from "./onboarding";
import { syncShots } from "./projects";
import { markPushed, runCheckpoint } from "./tests";
import { requestVariants } from "./variants";

// A finished creator account for demos: profile, competitor feed, today's
// ideas, three weeks of test history, a project that is ready to film and one
// whose variants render while you look around. Instagram is simulated.

const DEMO_EMAIL = "demo@trialcut.local";
const PERSONA = personaByKey("builder");
const DAY = 24 * 60 * 60 * 1000;
const HOUR = 60 * 60 * 1000;

const globals = globalThis as unknown as { __trialcutDemoSeed?: Promise<Creator> };

/** Returns the demo account, building it the first time. Concurrent calls share one build. */
export function ensureDemoAccount(): Promise<Creator> {
  const running = (globals.__trialcutDemoSeed ??= build().finally(() => {
    globals.__trialcutDemoSeed = undefined;
  }));
  return running;
}

async function build(): Promise<Creator> {
  await ensureDatabase();
  const email = normalizeEmail(DEMO_EMAIL);
  const [existing] = await db.select().from(creators).where(eq(creators.email, email));
  if (existing?.isDemo && existing.onboardingStep === "done") return existing;
  if (existing) await db.delete(creators).where(eq(creators.id, existing.id));

  const id = newId("cr");
  await db.insert(creators).values({
    id,
    email,
    name: "Sam Okafor",
    onboardingStep: "import",
    igMode: "simulated",
    igUserId: simulatedUserId(PERSONA.key),
    igUsername: PERSONA.handle,
    igFollowers: PERSONA.followers,
    settings: DEFAULT_SETTINGS,
    isDemo: true,
  });
  await db.insert(creatorProfiles).values({
    creatorId: id,
    answers: {
      niche: PERSONA.niche,
      audience: PERSONA.audience,
      feeling: PERSONA.feeling,
      formats: PERSONA.formats,
      cadence: PERSONA.cadence,
    },
    voice:
      "You talk like a builder a few steps ahead of your audience, not a guru. Short sentences, real numbers, and you admit what went wrong. You open on the claim, give one example from your own app, and stop. You never promise overnight results.",
    topics: ["Launching", "Pricing", "Design", "Marketing", "Motivation", "Tools"],
    formats: PERSONA.formats,
    hookStyles: [
      'Questions the viewer is already asking, like "Why does nobody tell you launch day is the easy part?"',
      'Telling people to stop doing something common, like "Stop making your app free."',
      'A small number and a clear promise, like "3 things I\'d do before launching my next app"',
    ],
    avoidWords: ["game-changer", "hack", "passive income", "10x", "crush it"],
    generatedBy: "offline",
  });

  await importReels(id);
  await db.update(creators).set({ onboardingStep: "done" }).where(eq(creators.id, id));
  await addCompetitors(id, PERSONA.competitors);
  await refreshCompetitors(id);

  const posters = await makePosters(id);
  await seedHistory(id, posters);
  await seedIdeas(id);
  await seedOpenProjects(id);

  // History made a lot of noise in the inbox. Keep it to what a creator would see this morning.
  await db.delete(notifications).where(eq(notifications.creatorId, id));
  const [latest] = await db
    .select({ test: tests, project: projects })
    .from(tests)
    .innerJoin(projects, eq(projects.id, tests.projectId))
    .where(and(eq(tests.creatorId, id), eq(tests.status, "decided")))
    .limit(1);
  if (latest?.test.winnerVariantId) {
    const [winner] = await db.select().from(variants).where(eq(variants.id, latest.test.winnerVariantId));
    await notify(id, {
      kind: "winner",
      title: `Variant ${winner?.ordinal ?? 1} won. Tap to share to your followers.`,
      body: `"${latest.project.title}": ${latest.test.decidedReason ?? ""}`,
      href: `/projects/${latest.project.id}/test`,
    });
  }
  await notify(id, {
    kind: "ideas_ready",
    title: "5 new ideas to film today",
    body: "Each one is built on a post that is overperforming on an account you track.",
    href: "/dashboard",
  });

  const [creator] = await db.select().from(creators).where(eq(creators.id, id));
  return creator;
}

async function makePosters(creatorId: string): Promise<string[]> {
  const tints: Array<[string, string]> = [
    ["#4b5560", "#1d2126"],
    ["#5a4a41", "#231c18"],
    ["#43543f", "#1a2118"],
    ["#51435a", "#1f1a24"],
    ["#5a5641", "#232118"],
  ];
  const keys: string[] = [];
  for (const [index, tint] of tints.entries()) {
    const key = `${creatorId}/demo/poster-${index}.png`;
    await writeFile(
      key,
      await sampleBackdrop(540, 960, { kind: "a_roll", title: "Past test", subtitle: "No render kept", tint }),
    );
    keys.push(key);
  }
  return keys;
}

// ---------------------------------------------------------------------------
// Scripts
// ---------------------------------------------------------------------------

const ALTERNATE_HOOKS: Record<HookType, (topic: string) => string> = {
  question: (topic) => `What if you've been doing ${topic} the hard way?`,
  contrarian: (topic) => `Stop overthinking ${topic}.`,
  number: (topic) => `3 things I'd tell anyone starting with ${topic}`,
  story: (topic) => `I got ${topic} wrong for a year. Here's what fixed it.`,
  bold_claim: (topic) => `${topic[0].toUpperCase()}${topic.slice(1)} is simpler than people make it.`,
  how_to: (topic) => `How to get ${topic} right this week`,
};

function scriptFromPost(post: PersonaPost, index: number): Script {
  const topic = post.topic.toLowerCase();
  const order: HookType[] = ["question", "contrarian", "number", "story", "bold_claim"];
  const others = order.filter((type) => type !== post.hookType);
  const alternates = [others[index % others.length], others[(index + 2) % others.length]];
  const sentences = post.body.split(/(?<=[.?!])\s+/).filter(Boolean);
  const claim = post.hook.replace(/[.?!]+$/, "");
  return {
    hooks: [
      { id: `h${index}a`, text: post.hook, type: post.hookType },
      ...alternates.map((type, slot) => ({ id: `h${index}${"bc"[slot]}`, text: ALTERNATE_HOOKS[type](topic), type })),
    ],
    beats: [
      { id: `b${index}a`, text: sentences[0] ?? post.body },
      { id: `b${index}b`, text: sentences.slice(1).join(" ") || "Most people skip this part because it feels too small to matter." },
      { id: `b${index}c`, text: "I ignored it on my first two apps, and both of them stalled within a month." },
      { id: `b${index}d`, text: "Try it for one week and write down what changes." },
    ],
    cta: "Follow for one of these every day.",
    headlines: [truncate(claim, 40), `The truth about ${topic}`, `${post.topic}, simplified`],
    captionShort: `${claim}.`,
    captionLong: `${claim}.\n\n${post.body}\n\nSave this for your next build. #buildinpublic #indiedev`,
  };
}

const LAUNCH_SCRIPT: Script = {
  hooks: [
    { id: "hl1", text: "Why does nobody tell you launch day is the easy part?", type: "question" },
    { id: "hl2", text: "Stop planning your launch. Plan the week after it.", type: "contrarian" },
    { id: "hl3", text: "I launched to zero users. Here is what I changed.", type: "story" },
  ],
  beats: [
    { id: "bl1", text: "The work starts the week after. Most apps die in the seven days after launch, not before it." },
    { id: "bl2", text: "So I run one checklist. Day one, I email every single signup myself." },
    { id: "bl3", text: "Day three, I ship the fix people asked for most, and I tell them it was their idea." },
    { id: "bl4", text: "Day seven, I post the numbers, good or bad. That post brings in more users than the launch did." },
  ],
  cta: "Follow, and I'll post the full checklist tomorrow.",
  headlines: ["Launch day is the easy part", "The 7 days after launch", "What nobody tells you about launching"],
  captionShort: "Launch day is the easy part.",
  captionLong:
    "Launch day is the easy part.\n\nThe seven days after decide whether anyone is still using your app next month. Here's the checklist I run.\n\n#buildinpublic #indiedev #applaunch",
};

const PRICING_SCRIPT: Script = {
  hooks: [
    { id: "hp1", text: "Stop making your app free.", type: "contrarian" },
    { id: "hp2", text: "Why are you giving your app away?", type: "question" },
    { id: "hp3", text: "I charged five dollars and my feedback got ten times better.", type: "story" },
  ],
  beats: [
    { id: "bp1", text: "Free users give you the least useful feedback. They signed up because it cost nothing, and they leave for the same reason." },
    { id: "bp2", text: "The day I charged five dollars, half my signups disappeared. The ones who stayed told me exactly what was broken." },
    { id: "bp3", text: "Paying is the only honest signal you get. It tells you the problem is real." },
    { id: "bp4", text: "So pick a price today. You can change it after twenty sales." },
  ],
  cta: "Follow, and I'll show you how I picked mine.",
  headlines: ["Stop making your app free", "Free is costing you", "Charge five dollars"],
  captionShort: "Stop making your app free.",
  captionLong:
    "Stop making your app free.\n\nA price is the fastest way to find out whether the problem is real. Start at five dollars and adjust after twenty sales.\n\n#buildinpublic #indiedev #pricing",
};

const BROLL = [
  [{ description: "Hands typing on a laptop", seconds: 2 }],
  [{ description: "Close-up of a notebook with a short list", seconds: 2.5 }],
  [{ description: "Walking shot from behind, outside", seconds: 3 }],
  [{ description: "Wide shot of the workspace", seconds: 3 }],
];

function brollFor(script: Script) {
  return Object.fromEntries(script.beats.map((beat, index) => [beat.id, BROLL[index % BROLL.length]]));
}

// ---------------------------------------------------------------------------
// Three weeks of finished tests
// ---------------------------------------------------------------------------

function stubPlan(script: Script, axes: VariantAxes, note: string): CutPlan {
  const duration = axes.length === "tight" ? 17.4 : 24.6;
  return {
    version: 1,
    canvas: { ...CANVAS },
    video: [],
    audio: [],
    captions: { style: axes.captions === "line" ? "line" : axes.captions === "none" ? "none" : "word", cues: [] },
    overlays: [],
    music:
      axes.audio === "trending"
        ? { source: "instagram_audio", audioId: "sim_audio_01", title: "Paper Kites at Noon", audioVolume: 22, videoVolume: 100 }
        : { source: "none" },
    post: { caption: axes.copy.startsWith("long") ? script.captionLong : script.captionShort, coverAtSec: 0.8 },
    duration,
    notes: note,
  };
}

async function seedHistory(creatorId: string, posters: string[]): Promise<void> {
  // How many days ago each past test was posted. The most recent is left for the creator to push.
  const ages = [1, 2, 3, 5, 7, 9, 11, 14, 17, 20];
  // Which of the persona's posts each test was about. Chosen so none repeats an open project or today's ideas.
  const subjects = [9, 8, 13, 6, 10, 15, 1, 7, 12, 17];
  for (const [index, daysAgo] of ages.entries()) {
    const post = PERSONA.posts[subjects[index] % PERSONA.posts.length];
    const script = scriptFromPost(post, index);
    const postedAt = new Date(Date.now() - daysAgo * DAY - 3 * HOUR);
    const projectId = newId("prj");
    await db.insert(projects).values({
      id: projectId,
      creatorId,
      title: post.hook.replace(/[.?!]+$/, ""),
      angle: post.body,
      topic: post.topic,
      format: post.format,
      status: "testing",
      script,
      variantCount: 12,
      generatedBy: "offline",
      createdAt: new Date(postedAt.getTime() - 5 * HOUR),
      updatedAt: postedAt,
    });

    const matrix = buildVariantMatrix(
      { hookIds: script.hooks.map((hook) => hook.id), hasBroll: true, headlineCount: 3, hasTrendingAudio: true },
      12,
      {},
      script,
    );
    const variantRows = matrix.map((entry, ordinal) => ({
      id: newId("var"),
      projectId,
      ordinal: ordinal + 1,
      label: entry.label,
      cutPlan: stubPlan(script, entry.axes, ordinal === 0 ? "The reference cut." : `Changes one thing: ${entry.label.toLowerCase()}.`),
      axes: entry.axes,
      changedAxis: entry.changedAxis,
      thumbKey: posters[(index + ordinal) % posters.length],
      duration: entry.axes.length === "tight" ? 17.4 : 24.6,
      status: "posted" as const,
      qa: { ok: true, attempts: 1, checks: [] },
      plannedBy: "offline" as const,
      createdAt: postedAt,
    }));
    await db.insert(variants).values(variantRows);

    const testId = newId("test");
    await db.insert(tests).values({
      id: testId,
      projectId,
      creatorId,
      status: "running",
      metric: "score",
      hourMs: env.simulatedHourMs,
      simulated: true,
      postedAt,
      createdAt: postedAt,
    });
    const postRows = variantRows.map((variant) => ({
      id: newId("tp"),
      testId,
      variantId: variant.id,
      igContainerId: `sim_container_${variant.id}`,
      igMediaId: `sim_media_${variant.id}`,
      graduationStrategy: "MANUAL" as const,
      status: "published" as const,
      postedAt,
      createdAt: postedAt,
    }));
    await db.insert(trialPosts).values(postRows);
    await db.insert(reels).values(
      variantRows.map((variant) => ({
        id: newId("reel"),
        creatorId,
        igMediaId: `sim_media_${variant.id}`,
        caption: variant.cutPlan.post.caption,
        thumbnailUrl: `/api/files/${variant.thumbKey}`,
        durationSec: variant.duration,
        postedAt,
        isTrial: true,
        variantId: variant.id,
        projectId,
        format: post.format,
        topic: post.topic,
        hookType: script.hooks.find((hook) => `script:${hook.id}` === variant.axes.hook)?.type ?? null,
      })),
    );

    // The same check-ins a live test goes through, run back to back.
    for (const hours of [1, 6, 24, 48]) await runCheckpoint(testId, hours);
    const [test] = await db.select().from(tests).where(eq(tests.id, testId));
    const decidedHours = test?.decidedAtHours ?? 24;
    await db
      .update(tests)
      .set({ decidedAt: new Date(postedAt.getTime() + decidedHours * HOUR) })
      .where(eq(tests.id, testId));
    for (const hours of [1, 6, 24, 48]) {
      await db
        .update(metricSnapshots)
        .set({ takenAt: new Date(Math.min(Date.now(), postedAt.getTime() + hours * HOUR)) })
        .where(and(inArray(metricSnapshots.trialPostId, postRows.map((row) => row.id)), eq(metricSnapshots.hours, hours)));
    }
    if (index > 0) {
      await markPushed(creatorId, testId);
      await db
        .update(tests)
        .set({ pushedAt: new Date(postedAt.getTime() + (decidedHours + 2) * HOUR) })
        .where(eq(tests.id, testId));
    }
  }
}

// ---------------------------------------------------------------------------
// Today's ideas
// ---------------------------------------------------------------------------

type CuratedIdea = {
  title: string;
  angle: string;
  why: string;
  topic: string;
  format: ReelFormat;
  hooks: string[];
  match: string;
};

const CURATED: CuratedIdea[] = [
  {
    title: "The one screen that decides if people keep your app",
    angle: "Show the first screen after signup in your own app, what it used to be, and what you replaced it with.",
    why: "The source is a bold claim about a single screen, which makes people check their own. Posts that send viewers to look at their own work get saved and sent to co-founders.",
    topic: "Design",
    format: "talking_head",
    hooks: [
      "This one screen decides if people keep your app.",
      "Is your first screen losing half your users?",
      "I deleted my onboarding tour. Retention went up.",
    ],
    match: "screen",
  },
  {
    title: "Three videos every app founder should post this week",
    angle: "Give the three videos, then show the one you posted yourself and what it brought in.",
    why: "A short numbered list with a deadline in it. People stay for all three, and the list is easy to act on the same day, so it gets saved.",
    topic: "Marketing",
    format: "list",
    hooks: [
      "3 videos every app founder should post this week",
      "Are you posting your app the wrong way?",
      "You don't need a marketing budget. You need these three videos.",
    ],
    match: "videos",
  },
  {
    title: "What I'd skip if I started building again",
    angle: "Name the two or three things you spent months on that made no difference, and the one thing you'd do in week one.",
    why: "A story hook with a number in it, from someone who has done the work. Viewers watch to find out which of their own habits is on the list.",
    topic: "Motivation",
    format: "story",
    hooks: [
      "I built apps for three years. Here's what I'd skip.",
      "What if most of what you're building doesn't matter?",
      "Stop polishing. Here's what actually moved my numbers.",
    ],
    match: "failed",
  },
  {
    title: "You don't need a new framework, you need a one-page spec",
    angle: "Show your one-page plan for a real feature and how it turned into a day of work instead of a week.",
    why: "It contradicts advice the audience hears every day, and then hands them something specific to copy. Contrarian openers get argued with, which is reach.",
    topic: "Tools",
    format: "broll_text",
    hooks: [
      "AI won't build your app. This one page will.",
      "Stop learning new frameworks.",
      "How I plan a feature in one page",
    ],
    match: "spec",
  },
  {
    title: "What happens when you raise your price",
    angle: "Talk through what you expect to lose and gain from a price rise, using your own numbers, and what you'd tell someone afraid to try it.",
    why: "The source post put a specific result in the first line. Pricing is the topic this audience is most anxious about, so a concrete before and after travels.",
    topic: "Pricing",
    format: "talking_head",
    hooks: [
      "Your first price is always too low.",
      "What actually happens when you double your price?",
      "Lifetime deals are costing you every future month.",
    ],
    match: "price",
  },
];

async function seedIdeas(creatorId: string): Promise<void> {
  const today = dayKey(new Date());
  if (claudeAvailable()) {
    // With a key, the real idea writer runs on the simulated feed.
    await generateIdeas(creatorId, today);
  }
  const existing = await db.select({ id: ideas.id }).from(ideas).where(and(eq(ideas.creatorId, creatorId), eq(ideas.batchDate, today)));
  if (existing.length >= 5) return;

  const feed = await outlierFeed(creatorId, { limit: 60, minScore: 1.3 });
  const used = new Set<string>();
  const base = Date.now();
  for (const [index, idea] of CURATED.entries()) {
    const source =
      feed.find((post) => !used.has(post.id) && post.caption.toLowerCase().includes(idea.match)) ??
      feed.find((post) => !used.has(post.id));
    if (source) used.add(source.id);
    await db.insert(ideas).values({
      id: newId("idea"),
      creatorId,
      batchDate: today,
      kind: "daily",
      title: idea.title,
      angle: idea.angle,
      why: idea.why,
      topic: idea.topic,
      format: idea.format,
      hooks: idea.hooks,
      sourcePostIds: source ? [source.id] : [],
      generatedBy: "offline",
      createdAt: new Date(base + index),
    });
  }

  await db.insert(ideas).values({
    id: newId("idea"),
    creatorId,
    batchDate: dayKey(new Date(Date.now() - 2 * DAY)),
    kind: "daily",
    title: "A day in the life of a solo founder",
    angle: "Film one full working day and cut it to thirty seconds.",
    why: "Day-in-the-life posts are doing well on two accounts you track.",
    topic: "Motivation",
    format: "broll_text",
    hooks: [],
    status: "dismissed",
    dismissReason: "Too hard to film",
    generatedBy: "offline",
    createdAt: new Date(Date.now() - 2 * DAY),
  });
}

// ---------------------------------------------------------------------------
// Projects in progress
// ---------------------------------------------------------------------------

async function seedOpenProjects(creatorId: string): Promise<void> {
  const yesterday = dayKey(new Date(Date.now() - DAY));
  const open: Array<{ title: string; angle: string; topic: string; format: ReelFormat; script: Script; prepare: boolean }> = [
    {
      title: "The 7 days after launch matter more than launch day",
      angle: "Walk through the checklist you run in the week after a launch, one day at a time.",
      topic: "Launching",
      format: "talking_head",
      script: LAUNCH_SCRIPT,
      prepare: false,
    },
    {
      title: "Stop making your app free",
      angle: "Make the case for charging from day one, with what happened when you did.",
      topic: "Pricing",
      format: "talking_head",
      script: PRICING_SCRIPT,
      prepare: true,
    },
  ];
  for (const [index, entry] of open.entries()) {
    const ideaId = newId("idea");
    await db.insert(ideas).values({
      id: ideaId,
      creatorId,
      batchDate: yesterday,
      kind: "daily",
      title: entry.title,
      angle: entry.angle,
      why: "Built on an overperforming post from an account you track.",
      topic: entry.topic,
      format: entry.format,
      hooks: entry.script.hooks.map((hook) => hook.text),
      status: "started",
      generatedBy: "offline",
      createdAt: new Date(Date.now() - DAY),
    });
    const projectId = newId("prj");
    await db.insert(projects).values({
      id: projectId,
      creatorId,
      ideaId,
      title: entry.title,
      angle: entry.angle,
      topic: entry.topic,
      format: entry.format,
      status: "filming",
      script: entry.script,
      variantCount: 12,
      createdAt: new Date(Date.now() - (index + 2) * HOUR),
    });
    await syncShots(projectId, entry.script, brollFor(entry.script));
    if (entry.prepare) {
      await enqueue("demo.prepare", { projectId, creatorId }, { creatorId, projectId, maxAttempts: 1 });
    }
  }
}

/**
 * Runs in the background after the demo account opens: films one project with
 * sample footage and renders its variants, so there is a batch ready to review
 * and B-roll in the library without waiting on the first click.
 */
export async function prepareDemoProject(creatorId: string, projectId: string): Promise<void> {
  await addSampleFootage(creatorId, projectId);
  // addSampleFootage queues an ingest. Do it here instead, so the next step can follow straight on.
  await db
    .update(jobs)
    .set({ status: "done", finishedAt: new Date() })
    .where(and(eq(jobs.dedupeKey, `ingest:${projectId}`), eq(jobs.status, "queued")));
  await ingestProject(projectId);
  await requestVariants(creatorId, projectId);
}
