CREATE TABLE "assets" (
	"id" text PRIMARY KEY NOT NULL,
	"creator_id" text NOT NULL,
	"project_id" text,
	"kind" text DEFAULT 'unknown' NOT NULL,
	"storage_key" text NOT NULL,
	"thumb_key" text,
	"filename" text NOT NULL,
	"size_bytes" integer DEFAULT 0 NOT NULL,
	"duration" real,
	"width" integer,
	"height" integer,
	"has_audio" boolean DEFAULT false NOT NULL,
	"transcript" jsonb,
	"description" text,
	"status" text DEFAULT 'uploaded' NOT NULL,
	"error" text,
	"shot_id" text,
	"in_library" boolean DEFAULT false NOT NULL,
	"source" text DEFAULT 'upload' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "competitor_posts" (
	"id" text PRIMARY KEY NOT NULL,
	"competitor_id" text NOT NULL,
	"creator_id" text NOT NULL,
	"ig_media_id" text NOT NULL,
	"caption" text DEFAULT '' NOT NULL,
	"permalink" text,
	"views" integer DEFAULT 0 NOT NULL,
	"likes" integer DEFAULT 0 NOT NULL,
	"comments" integer DEFAULT 0 NOT NULL,
	"posted_at" timestamp with time zone NOT NULL,
	"outlier_score" real DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "competitors" (
	"id" text PRIMARY KEY NOT NULL,
	"creator_id" text NOT NULL,
	"ig_username" text NOT NULL,
	"followers" integer,
	"median_views" integer DEFAULT 0 NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"status_detail" text,
	"last_fetched_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "creator_profiles" (
	"creator_id" text PRIMARY KEY NOT NULL,
	"answers" jsonb,
	"voice" text DEFAULT '' NOT NULL,
	"topics" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"formats" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"hook_styles" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"avoid_words" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"learnings" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"generated_by" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "creators" (
	"id" text PRIMARY KEY NOT NULL,
	"email" text NOT NULL,
	"name" text,
	"avatar_url" text,
	"onboarding_step" text DEFAULT 'connect' NOT NULL,
	"ig_mode" text DEFAULT 'none' NOT NULL,
	"ig_user_id" text,
	"ig_username" text,
	"fb_page_id" text,
	"ig_followers" integer,
	"tokens_enc" text,
	"median_views" integer DEFAULT 0 NOT NULL,
	"settings" jsonb NOT NULL,
	"is_demo" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "creators_email_unique" UNIQUE("email")
);
--> statement-breakpoint
CREATE TABLE "ideas" (
	"id" text PRIMARY KEY NOT NULL,
	"creator_id" text NOT NULL,
	"batch_date" text NOT NULL,
	"kind" text DEFAULT 'daily' NOT NULL,
	"title" text NOT NULL,
	"angle" text NOT NULL,
	"why" text DEFAULT '' NOT NULL,
	"topic" text DEFAULT '' NOT NULL,
	"source_post_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"source_reel_id" text,
	"format" text DEFAULT 'talking_head' NOT NULL,
	"hooks" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"status" text DEFAULT 'new' NOT NULL,
	"dismiss_reason" text,
	"generated_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "jobs" (
	"id" text PRIMARY KEY NOT NULL,
	"type" text NOT NULL,
	"payload" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"status" text DEFAULT 'queued' NOT NULL,
	"run_at" timestamp with time zone DEFAULT now() NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"max_attempts" integer DEFAULT 3 NOT NULL,
	"last_error" text,
	"dedupe_key" text,
	"creator_id" text,
	"project_id" text,
	"progress" text,
	"started_at" timestamp with time zone,
	"finished_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "magic_links" (
	"token_hash" text PRIMARY KEY NOT NULL,
	"email" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"used_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "metric_snapshots" (
	"id" text PRIMARY KEY NOT NULL,
	"trial_post_id" text NOT NULL,
	"hours" integer NOT NULL,
	"taken_at" timestamp with time zone DEFAULT now() NOT NULL,
	"views" integer DEFAULT 0 NOT NULL,
	"reach" integer DEFAULT 0 NOT NULL,
	"skip_rate" real DEFAULT 0 NOT NULL,
	"watch_time" real DEFAULT 0 NOT NULL,
	"likes" integer DEFAULT 0 NOT NULL,
	"comments" integer DEFAULT 0 NOT NULL,
	"shares" integer DEFAULT 0 NOT NULL,
	"saves" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "notifications" (
	"id" text PRIMARY KEY NOT NULL,
	"creator_id" text NOT NULL,
	"kind" text NOT NULL,
	"title" text NOT NULL,
	"body" text DEFAULT '' NOT NULL,
	"href" text,
	"external_url" text,
	"read_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "projects" (
	"id" text PRIMARY KEY NOT NULL,
	"creator_id" text NOT NULL,
	"idea_id" text,
	"kind" text DEFAULT 'filmed' NOT NULL,
	"title" text NOT NULL,
	"angle" text DEFAULT '' NOT NULL,
	"topic" text DEFAULT '' NOT NULL,
	"format" text DEFAULT 'talking_head' NOT NULL,
	"status" text DEFAULT 'scripting' NOT NULL,
	"script" jsonb,
	"faceless_spec" jsonb,
	"variant_count" integer DEFAULT 12 NOT NULL,
	"locked_axes" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"generated_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "reels" (
	"id" text PRIMARY KEY NOT NULL,
	"creator_id" text NOT NULL,
	"ig_media_id" text,
	"caption" text DEFAULT '' NOT NULL,
	"transcript" text,
	"permalink" text,
	"thumbnail_url" text,
	"duration_sec" real,
	"posted_at" timestamp with time zone NOT NULL,
	"is_trial" boolean DEFAULT false NOT NULL,
	"variant_id" text,
	"project_id" text,
	"format" text,
	"topic" text,
	"hook_type" text,
	"views" integer DEFAULT 0 NOT NULL,
	"reach" integer DEFAULT 0 NOT NULL,
	"likes" integer DEFAULT 0 NOT NULL,
	"comments" integer DEFAULT 0 NOT NULL,
	"shares" integer DEFAULT 0 NOT NULL,
	"saves" integer DEFAULT 0 NOT NULL,
	"skip_rate" real,
	"watch_time_sec" real,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "sessions" (
	"id" text PRIMARY KEY NOT NULL,
	"creator_id" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "shots" (
	"id" text PRIMARY KEY NOT NULL,
	"project_id" text NOT NULL,
	"type" text NOT NULL,
	"beat" text NOT NULL,
	"ordinal" integer NOT NULL,
	"description" text NOT NULL,
	"framing" text,
	"eyeline" text,
	"target_seconds" real,
	"done" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "tests" (
	"id" text PRIMARY KEY NOT NULL,
	"project_id" text NOT NULL,
	"creator_id" text NOT NULL,
	"status" text DEFAULT 'posting' NOT NULL,
	"metric" text DEFAULT 'score' NOT NULL,
	"hour_ms" integer NOT NULL,
	"simulated" boolean DEFAULT false NOT NULL,
	"posted_at" timestamp with time zone,
	"winner_variant_id" text,
	"decided_at" timestamp with time zone,
	"decided_at_hours" integer,
	"decided_reason" text,
	"pushed_at" timestamp with time zone,
	"error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "trending_audio" (
	"id" text PRIMARY KEY NOT NULL,
	"creator_id" text NOT NULL,
	"audio_id" text NOT NULL,
	"title" text NOT NULL,
	"artist" text,
	"duration_ms" integer,
	"audio_type" text DEFAULT 'music' NOT NULL,
	"fetched_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "trial_posts" (
	"id" text PRIMARY KEY NOT NULL,
	"test_id" text NOT NULL,
	"variant_id" text NOT NULL,
	"ig_container_id" text,
	"ig_media_id" text,
	"permalink" text,
	"graduation_strategy" text NOT NULL,
	"graduated" boolean DEFAULT false NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"error" text,
	"posted_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "variants" (
	"id" text PRIMARY KEY NOT NULL,
	"project_id" text NOT NULL,
	"ordinal" integer NOT NULL,
	"label" text NOT NULL,
	"cut_plan" jsonb NOT NULL,
	"axes" jsonb NOT NULL,
	"changed_axis" text,
	"render_key" text,
	"thumb_key" text,
	"duration" real,
	"status" text DEFAULT 'planned' NOT NULL,
	"qa" jsonb,
	"error" text,
	"planned_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "waitlist" (
	"email" text PRIMARY KEY NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "assets" ADD CONSTRAINT "assets_creator_id_creators_id_fk" FOREIGN KEY ("creator_id") REFERENCES "public"."creators"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "competitor_posts" ADD CONSTRAINT "competitor_posts_competitor_id_competitors_id_fk" FOREIGN KEY ("competitor_id") REFERENCES "public"."competitors"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "competitor_posts" ADD CONSTRAINT "competitor_posts_creator_id_creators_id_fk" FOREIGN KEY ("creator_id") REFERENCES "public"."creators"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "competitors" ADD CONSTRAINT "competitors_creator_id_creators_id_fk" FOREIGN KEY ("creator_id") REFERENCES "public"."creators"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "creator_profiles" ADD CONSTRAINT "creator_profiles_creator_id_creators_id_fk" FOREIGN KEY ("creator_id") REFERENCES "public"."creators"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ideas" ADD CONSTRAINT "ideas_creator_id_creators_id_fk" FOREIGN KEY ("creator_id") REFERENCES "public"."creators"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "metric_snapshots" ADD CONSTRAINT "metric_snapshots_trial_post_id_trial_posts_id_fk" FOREIGN KEY ("trial_post_id") REFERENCES "public"."trial_posts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_creator_id_creators_id_fk" FOREIGN KEY ("creator_id") REFERENCES "public"."creators"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "projects" ADD CONSTRAINT "projects_creator_id_creators_id_fk" FOREIGN KEY ("creator_id") REFERENCES "public"."creators"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reels" ADD CONSTRAINT "reels_creator_id_creators_id_fk" FOREIGN KEY ("creator_id") REFERENCES "public"."creators"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_creator_id_creators_id_fk" FOREIGN KEY ("creator_id") REFERENCES "public"."creators"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shots" ADD CONSTRAINT "shots_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tests" ADD CONSTRAINT "tests_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tests" ADD CONSTRAINT "tests_creator_id_creators_id_fk" FOREIGN KEY ("creator_id") REFERENCES "public"."creators"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trending_audio" ADD CONSTRAINT "trending_audio_creator_id_creators_id_fk" FOREIGN KEY ("creator_id") REFERENCES "public"."creators"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trial_posts" ADD CONSTRAINT "trial_posts_test_id_tests_id_fk" FOREIGN KEY ("test_id") REFERENCES "public"."tests"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trial_posts" ADD CONSTRAINT "trial_posts_variant_id_variants_id_fk" FOREIGN KEY ("variant_id") REFERENCES "public"."variants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "variants" ADD CONSTRAINT "variants_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "assets_project_idx" ON "assets" USING btree ("project_id");--> statement-breakpoint
CREATE INDEX "assets_library_idx" ON "assets" USING btree ("creator_id","in_library");--> statement-breakpoint
CREATE INDEX "competitor_posts_feed_idx" ON "competitor_posts" USING btree ("creator_id","posted_at");--> statement-breakpoint
CREATE UNIQUE INDEX "competitor_posts_media_idx" ON "competitor_posts" USING btree ("competitor_id","ig_media_id");--> statement-breakpoint
CREATE UNIQUE INDEX "competitors_handle_idx" ON "competitors" USING btree ("creator_id","ig_username");--> statement-breakpoint
CREATE INDEX "ideas_creator_idx" ON "ideas" USING btree ("creator_id","batch_date");--> statement-breakpoint
CREATE INDEX "jobs_due_idx" ON "jobs" USING btree ("status","run_at");--> statement-breakpoint
CREATE INDEX "jobs_project_idx" ON "jobs" USING btree ("project_id","status");--> statement-breakpoint
CREATE INDEX "jobs_dedupe_idx" ON "jobs" USING btree ("dedupe_key","status");--> statement-breakpoint
CREATE UNIQUE INDEX "metric_snapshots_idx" ON "metric_snapshots" USING btree ("trial_post_id","hours");--> statement-breakpoint
CREATE INDEX "notifications_creator_idx" ON "notifications" USING btree ("creator_id","created_at");--> statement-breakpoint
CREATE INDEX "projects_creator_idx" ON "projects" USING btree ("creator_id","created_at");--> statement-breakpoint
CREATE INDEX "reels_creator_idx" ON "reels" USING btree ("creator_id","posted_at");--> statement-breakpoint
CREATE UNIQUE INDEX "reels_media_idx" ON "reels" USING btree ("creator_id","ig_media_id");--> statement-breakpoint
CREATE INDEX "sessions_creator_idx" ON "sessions" USING btree ("creator_id");--> statement-breakpoint
CREATE INDEX "shots_project_idx" ON "shots" USING btree ("project_id","ordinal");--> statement-breakpoint
CREATE UNIQUE INDEX "tests_project_idx" ON "tests" USING btree ("project_id");--> statement-breakpoint
CREATE INDEX "tests_creator_idx" ON "tests" USING btree ("creator_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "trending_audio_idx" ON "trending_audio" USING btree ("creator_id","audio_id");--> statement-breakpoint
CREATE INDEX "trial_posts_test_idx" ON "trial_posts" USING btree ("test_id");--> statement-breakpoint
CREATE UNIQUE INDEX "trial_posts_variant_idx" ON "trial_posts" USING btree ("variant_id");--> statement-breakpoint
CREATE INDEX "variants_project_idx" ON "variants" USING btree ("project_id","ordinal");