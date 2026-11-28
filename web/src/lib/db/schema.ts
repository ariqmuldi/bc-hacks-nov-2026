import {
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  real,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";
import type {
  CreatorSettings,
  CutPlan,
  FacelessSpec,
  GraduationStrategy,
  HookType,
  IgMode,
  JobStatus,
  OnboardingStep,
  PrimaryMetric,
  ProfileAnswers,
  ProfileLearning,
  QaReport,
  ReelFormat,
  Script,
  Transcript,
  VariantAxes,
} from "@/types/domain";

const ts = (name: string) => timestamp(name, { withTimezone: true, mode: "date" });
const createdAt = () => ts("created_at").notNull().defaultNow();

// ---------------------------------------------------------------------------
// Accounts
// ---------------------------------------------------------------------------

export const creators = pgTable("creators", {
  id: text("id").primaryKey(),
  email: text("email").notNull().unique(),
  name: text("name"),
  avatarUrl: text("avatar_url"),
  onboardingStep: text("onboarding_step").$type<OnboardingStep>().notNull().default("connect"),
  igMode: text("ig_mode").$type<IgMode>().notNull().default("none"),
  igUserId: text("ig_user_id"),
  igUsername: text("ig_username"),
  fbPageId: text("fb_page_id"),
  igFollowers: integer("ig_followers"),
  /** Encrypted JSON: the Facebook user token and when it expires. */
  tokensEnc: text("tokens_enc"),
  /** Median views of the creator's last 30 reels. Recomputed on import and after each test. */
  medianViews: integer("median_views").notNull().default(0),
  settings: jsonb("settings").$type<CreatorSettings>().notNull(),
  isDemo: boolean("is_demo").notNull().default(false),
  createdAt: createdAt(),
});

export const sessions = pgTable(
  "sessions",
  {
    /** SHA-256 of the cookie value, so a database leak can't be replayed. */
    id: text("id").primaryKey(),
    creatorId: text("creator_id")
      .notNull()
      .references(() => creators.id, { onDelete: "cascade" }),
    expiresAt: ts("expires_at").notNull(),
    createdAt: createdAt(),
  },
  (t) => [index("sessions_creator_idx").on(t.creatorId)],
);

export const magicLinks = pgTable("magic_links", {
  tokenHash: text("token_hash").primaryKey(),
  email: text("email").notNull(),
  expiresAt: ts("expires_at").notNull(),
  usedAt: ts("used_at"),
  createdAt: createdAt(),
});

export const waitlist = pgTable("waitlist", {
  email: text("email").primaryKey(),
  createdAt: createdAt(),
});

export const creatorProfiles = pgTable("creator_profiles", {
  creatorId: text("creator_id")
    .primaryKey()
    .references(() => creators.id, { onDelete: "cascade" }),
  answers: jsonb("answers").$type<ProfileAnswers>(),
  voice: text("voice").notNull().default(""),
  topics: jsonb("topics").$type<string[]>().notNull().default([]),
  formats: jsonb("formats").$type<ReelFormat[]>().notNull().default([]),
  hookStyles: jsonb("hook_styles").$type<string[]>().notNull().default([]),
  avoidWords: jsonb("avoid_words").$type<string[]>().notNull().default([]),
  /** What tests and dismissed ideas have taught the system, newest last. */
  learnings: jsonb("learnings").$type<ProfileLearning[]>().notNull().default([]),
  generatedBy: text("generated_by").$type<"claude" | "offline">(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
});

// ---------------------------------------------------------------------------
// The creator's own reels (imported, plus every reel the product posts)
// ---------------------------------------------------------------------------

export const reels = pgTable(
  "reels",
  {
    id: text("id").primaryKey(),
    creatorId: text("creator_id")
      .notNull()
      .references(() => creators.id, { onDelete: "cascade" }),
    igMediaId: text("ig_media_id"),
    caption: text("caption").notNull().default(""),
    transcript: text("transcript"),
    permalink: text("permalink"),
    thumbnailUrl: text("thumbnail_url"),
    durationSec: real("duration_sec"),
    postedAt: ts("posted_at").notNull(),
    isTrial: boolean("is_trial").notNull().default(false),
    /** Set when this reel was posted by a test. */
    variantId: text("variant_id"),
    projectId: text("project_id"),
    format: text("format").$type<ReelFormat>(),
    topic: text("topic"),
    hookType: text("hook_type").$type<HookType>(),
    views: integer("views").notNull().default(0),
    reach: integer("reach").notNull().default(0),
    likes: integer("likes").notNull().default(0),
    comments: integer("comments").notNull().default(0),
    shares: integer("shares").notNull().default(0),
    saves: integer("saves").notNull().default(0),
    skipRate: real("skip_rate"),
    watchTimeSec: real("watch_time_sec"),
    createdAt: createdAt(),
  },
  (t) => [
    index("reels_creator_idx").on(t.creatorId, t.postedAt),
    uniqueIndex("reels_media_idx").on(t.creatorId, t.igMediaId),
  ],
);

// ---------------------------------------------------------------------------
// Competitor tracking and ideas
// ---------------------------------------------------------------------------

export const competitors = pgTable(
  "competitors",
  {
    id: text("id").primaryKey(),
    creatorId: text("creator_id")
      .notNull()
      .references(() => creators.id, { onDelete: "cascade" }),
    igUsername: text("ig_username").notNull(),
    followers: integer("followers"),
    medianViews: integer("median_views").notNull().default(0),
    status: text("status").$type<"pending" | "ok" | "unavailable">().notNull().default("pending"),
    statusDetail: text("status_detail"),
    lastFetchedAt: ts("last_fetched_at"),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("competitors_handle_idx").on(t.creatorId, t.igUsername)],
);

export const competitorPosts = pgTable(
  "competitor_posts",
  {
    id: text("id").primaryKey(),
    competitorId: text("competitor_id")
      .notNull()
      .references(() => competitors.id, { onDelete: "cascade" }),
    creatorId: text("creator_id")
      .notNull()
      .references(() => creators.id, { onDelete: "cascade" }),
    igMediaId: text("ig_media_id").notNull(),
    caption: text("caption").notNull().default(""),
    permalink: text("permalink"),
    views: integer("views").notNull().default(0),
    likes: integer("likes").notNull().default(0),
    comments: integer("comments").notNull().default(0),
    postedAt: ts("posted_at").notNull(),
    /** This post's views divided by its account's median views. */
    outlierScore: real("outlier_score").notNull().default(0),
    createdAt: createdAt(),
  },
  (t) => [
    index("competitor_posts_feed_idx").on(t.creatorId, t.postedAt),
    uniqueIndex("competitor_posts_media_idx").on(t.competitorId, t.igMediaId),
  ],
);

export const ideas = pgTable(
  "ideas",
  {
    id: text("id").primaryKey(),
    creatorId: text("creator_id")
      .notNull()
      .references(() => creators.id, { onDelete: "cascade" }),
    /** The morning this idea was generated for, as YYYY-MM-DD. */
    batchDate: text("batch_date").notNull(),
    kind: text("kind").$type<"daily" | "sequel" | "remake" | "faceless">().notNull().default("daily"),
    title: text("title").notNull(),
    angle: text("angle").notNull(),
    /** The pattern behind the source post, in one or two sentences. */
    why: text("why").notNull().default(""),
    topic: text("topic").notNull().default(""),
    sourcePostIds: jsonb("source_post_ids").$type<string[]>().notNull().default([]),
    sourceReelId: text("source_reel_id"),
    format: text("format").$type<ReelFormat>().notNull().default("talking_head"),
    hooks: jsonb("hooks").$type<string[]>().notNull().default([]),
    status: text("status").$type<"new" | "saved" | "started" | "dismissed">().notNull().default("new"),
    dismissReason: text("dismiss_reason"),
    generatedBy: text("generated_by").$type<"claude" | "offline">(),
    createdAt: createdAt(),
  },
  (t) => [index("ideas_creator_idx").on(t.creatorId, t.batchDate)],
);

// ---------------------------------------------------------------------------
// Projects, footage, variants
// ---------------------------------------------------------------------------

export type ProjectStatus =
  | "scripting"
  | "filming"
  | "editing"
  | "review"
  | "testing"
  | "decided"
  | "pushed";

export const projects = pgTable(
  "projects",
  {
    id: text("id").primaryKey(),
    creatorId: text("creator_id")
      .notNull()
      .references(() => creators.id, { onDelete: "cascade" }),
    ideaId: text("idea_id"),
    kind: text("kind").$type<"filmed" | "faceless">().notNull().default("filmed"),
    title: text("title").notNull(),
    angle: text("angle").notNull().default(""),
    topic: text("topic").notNull().default(""),
    format: text("format").$type<ReelFormat>().notNull().default("talking_head"),
    status: text("status").$type<ProjectStatus>().notNull().default("scripting"),
    script: jsonb("script").$type<Script>(),
    facelessSpec: jsonb("faceless_spec").$type<FacelessSpec>(),
    variantCount: integer("variant_count").notNull().default(12),
    /** Axes the creator has pinned to one value, so the test doesn't vary them. */
    lockedAxes: jsonb("locked_axes").$type<Partial<VariantAxes>>().notNull().default({}),
    generatedBy: text("generated_by").$type<"claude" | "offline">(),
    createdAt: createdAt(),
    updatedAt: ts("updated_at").notNull().defaultNow(),
  },
  (t) => [index("projects_creator_idx").on(t.creatorId, t.createdAt)],
);

export const shots = pgTable(
  "shots",
  {
    id: text("id").primaryKey(),
    projectId: text("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    type: text("type").$type<"a_roll" | "b_roll">().notNull(),
    /** "hook:<id>", "beat:<id>" or "cta": the part of the script this shot covers. */
    beat: text("beat").notNull(),
    ordinal: integer("ordinal").notNull(),
    description: text("description").notNull(),
    framing: text("framing"),
    eyeline: text("eyeline"),
    targetSeconds: real("target_seconds"),
    done: boolean("done").notNull().default(false),
    createdAt: createdAt(),
  },
  (t) => [index("shots_project_idx").on(t.projectId, t.ordinal)],
);

export type AssetStatus = "uploaded" | "processing" | "ready" | "failed";

export const assets = pgTable(
  "assets",
  {
    id: text("id").primaryKey(),
    creatorId: text("creator_id")
      .notNull()
      .references(() => creators.id, { onDelete: "cascade" }),
    /** Null for library-only clips such as stock footage. */
    projectId: text("project_id"),
    kind: text("kind").$type<"a_roll" | "b_roll" | "unknown">().notNull().default("unknown"),
    storageKey: text("storage_key").notNull(),
    thumbKey: text("thumb_key"),
    filename: text("filename").notNull(),
    sizeBytes: integer("size_bytes").notNull().default(0),
    duration: real("duration"),
    width: integer("width"),
    height: integer("height"),
    hasAudio: boolean("has_audio").notNull().default(false),
    transcript: jsonb("transcript").$type<Transcript>(),
    /** What the clip shows, in plain words. Used to match B-roll and to search the library. */
    description: text("description"),
    status: text("status").$type<AssetStatus>().notNull().default("uploaded"),
    error: text("error"),
    /** The shot this clip was matched to. Null means it sits in the unmatched tray. */
    shotId: text("shot_id"),
    /** B-roll is kept for reuse in faceless reels. */
    inLibrary: boolean("in_library").notNull().default(false),
    source: text("source").$type<"upload" | "sample" | "stock">().notNull().default("upload"),
    createdAt: createdAt(),
  },
  (t) => [
    index("assets_project_idx").on(t.projectId),
    index("assets_library_idx").on(t.creatorId, t.inLibrary),
  ],
);

export type VariantStatus =
  | "planned"
  | "rendering"
  | "ready"
  | "flagged"
  | "removed"
  | "approved"
  | "posted";

export const variants = pgTable(
  "variants",
  {
    id: text("id").primaryKey(),
    projectId: text("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    ordinal: integer("ordinal").notNull(),
    /** What makes this variant different, in a few words. */
    label: text("label").notNull(),
    cutPlan: jsonb("cut_plan").$type<CutPlan>().notNull(),
    axes: jsonb("axes").$type<VariantAxes>().notNull(),
    /** The axis this variant changes against the baseline. Null for the baseline itself. */
    changedAxis: text("changed_axis"),
    renderKey: text("render_key"),
    thumbKey: text("thumb_key"),
    duration: real("duration"),
    status: text("status").$type<VariantStatus>().notNull().default("planned"),
    qa: jsonb("qa").$type<QaReport>(),
    error: text("error"),
    plannedBy: text("planned_by").$type<"claude" | "offline">(),
    createdAt: createdAt(),
  },
  (t) => [index("variants_project_idx").on(t.projectId, t.ordinal)],
);

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

export type TestStatus = "posting" | "running" | "decided" | "pushed" | "failed";

export const tests = pgTable(
  "tests",
  {
    id: text("id").primaryKey(),
    projectId: text("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    creatorId: text("creator_id")
      .notNull()
      .references(() => creators.id, { onDelete: "cascade" }),
    status: text("status").$type<TestStatus>().notNull().default("posting"),
    metric: text("metric").$type<PrimaryMetric>().notNull().default("score"),
    /** Milliseconds per test hour. One real hour live, a few seconds when simulated. */
    hourMs: integer("hour_ms").notNull(),
    simulated: boolean("simulated").notNull().default(false),
    postedAt: ts("posted_at"),
    winnerVariantId: text("winner_variant_id"),
    decidedAt: ts("decided_at"),
    decidedAtHours: integer("decided_at_hours"),
    decidedReason: text("decided_reason"),
    /** The creator tapped through to share the winner with their followers. */
    pushedAt: ts("pushed_at"),
    error: text("error"),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("tests_project_idx").on(t.projectId),
    index("tests_creator_idx").on(t.creatorId, t.createdAt),
  ],
);

export const trialPosts = pgTable(
  "trial_posts",
  {
    id: text("id").primaryKey(),
    testId: text("test_id")
      .notNull()
      .references(() => tests.id, { onDelete: "cascade" }),
    variantId: text("variant_id")
      .notNull()
      .references(() => variants.id, { onDelete: "cascade" }),
    igContainerId: text("ig_container_id"),
    igMediaId: text("ig_media_id"),
    permalink: text("permalink"),
    graduationStrategy: text("graduation_strategy").$type<GraduationStrategy>().notNull(),
    graduated: boolean("graduated").notNull().default(false),
    status: text("status").$type<"pending" | "published" | "failed">().notNull().default("pending"),
    error: text("error"),
    postedAt: ts("posted_at"),
    createdAt: createdAt(),
  },
  (t) => [
    index("trial_posts_test_idx").on(t.testId),
    uniqueIndex("trial_posts_variant_idx").on(t.variantId),
  ],
);

export const metricSnapshots = pgTable(
  "metric_snapshots",
  {
    id: text("id").primaryKey(),
    trialPostId: text("trial_post_id")
      .notNull()
      .references(() => trialPosts.id, { onDelete: "cascade" }),
    /** Which check-in this is: 1, 6, 24 or 48 hours after posting. */
    hours: integer("hours").notNull(),
    takenAt: ts("taken_at").notNull().defaultNow(),
    views: integer("views").notNull().default(0),
    reach: integer("reach").notNull().default(0),
    skipRate: real("skip_rate").notNull().default(0),
    watchTime: real("watch_time").notNull().default(0),
    likes: integer("likes").notNull().default(0),
    comments: integer("comments").notNull().default(0),
    shares: integer("shares").notNull().default(0),
    saves: integer("saves").notNull().default(0),
  },
  (t) => [uniqueIndex("metric_snapshots_idx").on(t.trialPostId, t.hours)],
);

// ---------------------------------------------------------------------------
// Supporting tables
// ---------------------------------------------------------------------------

export const notifications = pgTable(
  "notifications",
  {
    id: text("id").primaryKey(),
    creatorId: text("creator_id")
      .notNull()
      .references(() => creators.id, { onDelete: "cascade" }),
    kind: text("kind")
      .$type<"winner" | "test_posted" | "render_done" | "ideas_ready" | "faceless_ready" | "problem">()
      .notNull(),
    title: text("title").notNull(),
    body: text("body").notNull().default(""),
    /** In-app destination. */
    href: text("href"),
    /** Outside destination, such as the winning reel in Instagram. */
    externalUrl: text("external_url"),
    readAt: ts("read_at"),
    createdAt: createdAt(),
  },
  (t) => [index("notifications_creator_idx").on(t.creatorId, t.createdAt)],
);

export const trendingAudio = pgTable(
  "trending_audio",
  {
    id: text("id").primaryKey(),
    creatorId: text("creator_id")
      .notNull()
      .references(() => creators.id, { onDelete: "cascade" }),
    audioId: text("audio_id").notNull(),
    title: text("title").notNull(),
    artist: text("artist"),
    durationMs: integer("duration_ms"),
    audioType: text("audio_type").$type<"music" | "original_sound">().notNull().default("music"),
    fetchedAt: ts("fetched_at").notNull().defaultNow(),
  },
  (t) => [uniqueIndex("trending_audio_idx").on(t.creatorId, t.audioId)],
);

/** The durable job queue. Everything slow runs from here, with retries and scheduled runs. */
export const jobs = pgTable(
  "jobs",
  {
    id: text("id").primaryKey(),
    type: text("type").notNull(),
    payload: jsonb("payload").$type<Record<string, unknown>>().notNull().default({}),
    status: text("status").$type<JobStatus>().notNull().default("queued"),
    runAt: ts("run_at").notNull().defaultNow(),
    attempts: integer("attempts").notNull().default(0),
    maxAttempts: integer("max_attempts").notNull().default(3),
    lastError: text("last_error"),
    /** A queued or running job with the same key is not enqueued twice. */
    dedupeKey: text("dedupe_key"),
    creatorId: text("creator_id"),
    projectId: text("project_id"),
    /** Short human-readable progress, shown in the UI while the job runs. */
    progress: text("progress"),
    startedAt: ts("started_at"),
    finishedAt: ts("finished_at"),
    createdAt: createdAt(),
  },
  (t) => [
    index("jobs_due_idx").on(t.status, t.runAt),
    index("jobs_project_idx").on(t.projectId, t.status),
    index("jobs_dedupe_idx").on(t.dedupeKey, t.status),
  ],
);

export type Creator = typeof creators.$inferSelect;
export type CreatorProfile = typeof creatorProfiles.$inferSelect;
export type Reel = typeof reels.$inferSelect;
export type Competitor = typeof competitors.$inferSelect;
export type CompetitorPost = typeof competitorPosts.$inferSelect;
export type Idea = typeof ideas.$inferSelect;
export type Project = typeof projects.$inferSelect;
export type Shot = typeof shots.$inferSelect;
export type Asset = typeof assets.$inferSelect;
export type Variant = typeof variants.$inferSelect;
export type Test = typeof tests.$inferSelect;
export type TrialPost = typeof trialPosts.$inferSelect;
export type MetricSnapshot = typeof metricSnapshots.$inferSelect;
export type Notification = typeof notifications.$inferSelect;
export type Job = typeof jobs.$inferSelect;
export type TrendingAudio = typeof trendingAudio.$inferSelect;
