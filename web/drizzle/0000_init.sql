CREATE TABLE "app_meta" (
	"key" text PRIMARY KEY NOT NULL,
	"value" jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "audit_log" (
	"id" text PRIMARY KEY NOT NULL,
	"business_id" text,
	"actor_type" text NOT NULL,
	"actor_id" text,
	"actor_name" text DEFAULT '' NOT NULL,
	"action" text NOT NULL,
	"target_type" text,
	"target_id" text,
	"summary" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "businesses" (
	"id" text PRIMARY KEY NOT NULL,
	"slug" text NOT NULL,
	"name" text NOT NULL,
	"category" text DEFAULT 'other' NOT NULL,
	"tagline" text DEFAULT '' NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"address" text DEFAULT '' NOT NULL,
	"city" text DEFAULT '' NOT NULL,
	"latitude" double precision,
	"longitude" double precision,
	"phone" text,
	"website" text,
	"timezone" text DEFAULT 'America/Vancouver' NOT NULL,
	"hours" jsonb,
	"status" text DEFAULT 'draft' NOT NULL,
	"verified_at" timestamp with time zone,
	"avg_order_value_cents" integer DEFAULT 650 NOT NULL,
	"design" jsonb NOT NULL,
	"design_version" integer DEFAULT 1 NOT NULL,
	"settings" jsonb NOT NULL,
	"is_demo" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "campaigns" (
	"id" text PRIMARY KEY NOT NULL,
	"business_id" text NOT NULL,
	"kind" text NOT NULL,
	"template_key" text,
	"name" text NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"status" text DEFAULT 'draft' NOT NULL,
	"message_kind" text DEFAULT 'marketing' NOT NULL,
	"trigger" jsonb NOT NULL,
	"audience" jsonb NOT NULL,
	"variants" jsonb NOT NULL,
	"offer_template" jsonb,
	"holdout_percent" integer DEFAULT 0 NOT NULL,
	"priority" integer DEFAULT 50 NOT NULL,
	"cooldown_days" integer DEFAULT 30 NOT NULL,
	"conversion_window_days" integer DEFAULT 7 NOT NULL,
	"scheduled_for" timestamp with time zone,
	"sent_at" timestamp with time zone,
	"last_run_at" timestamp with time zone,
	"paused_reason" text,
	"weekly_budget_cents" integer,
	"created_by" text DEFAULT 'user' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "card_offers" (
	"id" text PRIMARY KEY NOT NULL,
	"card_id" text NOT NULL,
	"offer_id" text NOT NULL,
	"business_id" text NOT NULL,
	"assigned_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone,
	"redeemed_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "cards" (
	"id" text PRIMARY KEY NOT NULL,
	"business_id" text NOT NULL,
	"program_id" text NOT NULL,
	"consumer_id" text NOT NULL,
	"serial" text NOT NULL,
	"scan_code" text NOT NULL,
	"access_token" text NOT NULL,
	"wallet_auth_token" text NOT NULL,
	"stamps" integer DEFAULT 0 NOT NULL,
	"lifetime_stamps" integer DEFAULT 0 NOT NULL,
	"visit_count" integer DEFAULT 0 NOT NULL,
	"avg_gap_days" real,
	"last_visit_at" timestamp with time zone,
	"joined_at" timestamp with time zone DEFAULT now() NOT NULL,
	"source" text DEFAULT 'tap' NOT NULL,
	"marketing_opt_in" boolean DEFAULT true NOT NULL,
	"display_name" text,
	"birthday_month" integer,
	"birthday_day" integer,
	"phone" text,
	"email" text,
	"tags" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"notes" text,
	"is_vip" boolean DEFAULT false NOT NULL,
	"blocked_at" timestamp with time zone,
	"removed_at" timestamp with time zone,
	"apple_installed_at" timestamp with time zone,
	"google_saved_at" timestamp with time zone,
	"current_message" text,
	"current_message_at" timestamp with time zone,
	"pass_updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "consumers" (
	"id" text PRIMARY KEY NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "devices" (
	"id" text PRIMARY KEY NOT NULL,
	"consumer_id" text NOT NULL,
	"token_hash" text NOT NULL,
	"platform" text NOT NULL,
	"push_token" text,
	"app_version" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_seen_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "events" (
	"id" text PRIMARY KEY NOT NULL,
	"business_id" text NOT NULL,
	"card_id" text NOT NULL,
	"type" text NOT NULL,
	"stamps_delta" integer DEFAULT 0 NOT NULL,
	"amount_cents" integer,
	"is_visit" boolean DEFAULT false NOT NULL,
	"reward_id" text,
	"offer_id" text,
	"tap_key_id" text,
	"staff_id" text,
	"user_id" text,
	"source" text NOT NULL,
	"reason" text,
	"meta" jsonb,
	"undone_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "memberships" (
	"user_id" text NOT NULL,
	"business_id" text NOT NULL,
	"role" text DEFAULT 'owner' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "memberships_user_id_business_id_pk" PRIMARY KEY("user_id","business_id")
);
--> statement-breakpoint
CREATE TABLE "messages" (
	"id" text PRIMARY KEY NOT NULL,
	"business_id" text NOT NULL,
	"card_id" text NOT NULL,
	"campaign_id" text,
	"variant_id" text,
	"kind" text NOT NULL,
	"body" text NOT NULL,
	"status" text NOT NULL,
	"skip_reason" text,
	"scheduled_for" timestamp with time zone,
	"sent_at" timestamp with time zone,
	"offer_id" text,
	"dedupe_key" text,
	"converted_at" timestamp with time zone,
	"conversion_amount_cents" integer,
	"delivery" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "offers" (
	"id" text PRIMARY KEY NOT NULL,
	"business_id" text NOT NULL,
	"campaign_id" text,
	"title" text NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"kind" text NOT NULL,
	"value" integer DEFAULT 0 NOT NULL,
	"scope" text DEFAULT 'everyone' NOT NULL,
	"starts_at" timestamp with time zone DEFAULT now() NOT NULL,
	"ends_at" timestamp with time zone,
	"limit_per_card" integer DEFAULT 1 NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "programs" (
	"id" text PRIMARY KEY NOT NULL,
	"business_id" text NOT NULL,
	"name" text NOT NULL,
	"stamps_required" integer DEFAULT 10 NOT NULL,
	"stamps_per_visit" integer DEFAULT 1 NOT NULL,
	"reward_title" text NOT NULL,
	"reward_description" text DEFAULT '' NOT NULL,
	"reward_value_cents" integer DEFAULT 500 NOT NULL,
	"reward_cost_cents" integer DEFAULT 150 NOT NULL,
	"welcome_stamps" integer DEFAULT 1 NOT NULL,
	"cooldown_minutes" integer DEFAULT 30 NOT NULL,
	"daily_max_stamps" integer DEFAULT 4 NOT NULL,
	"reward_expiry_days" integer DEFAULT 90,
	"terms" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "rate_limits" (
	"key" text PRIMARY KEY NOT NULL,
	"count" integer DEFAULT 0 NOT NULL,
	"reset_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "rewards" (
	"id" text PRIMARY KEY NOT NULL,
	"card_id" text NOT NULL,
	"business_id" text NOT NULL,
	"title" text NOT NULL,
	"value_cents" integer DEFAULT 0 NOT NULL,
	"cost_cents" integer DEFAULT 0 NOT NULL,
	"source" text DEFAULT 'earned' NOT NULL,
	"earned_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone,
	"redeemed_at" timestamp with time zone,
	"voided_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "staff_members" (
	"id" text PRIMARY KEY NOT NULL,
	"business_id" text NOT NULL,
	"name" text NOT NULL,
	"pin_lookup" text NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"last_active_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "tap_codes" (
	"code" text PRIMARY KEY NOT NULL,
	"tap_key_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"used_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "tap_keys" (
	"id" text PRIMARY KEY NOT NULL,
	"business_id" text NOT NULL,
	"public_id" text NOT NULL,
	"name" text NOT NULL,
	"mode" text DEFAULT 'static' NOT NULL,
	"sdm_meta_key" text,
	"sdm_file_key" text,
	"last_counter" integer DEFAULT 0 NOT NULL,
	"tag_uid" text,
	"staff_id" text,
	"active" boolean DEFAULT true NOT NULL,
	"last_used_at" timestamp with time zone,
	"tap_count" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "tap_sessions" (
	"id" text PRIMARY KEY NOT NULL,
	"tap_key_id" text NOT NULL,
	"business_id" text NOT NULL,
	"proof" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"completed_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" text PRIMARY KEY NOT NULL,
	"email" text NOT NULL,
	"name" text NOT NULL,
	"password_hash" text NOT NULL,
	"is_admin" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "wallet_registrations" (
	"id" text PRIMARY KEY NOT NULL,
	"device_library_id" text NOT NULL,
	"pass_type_id" text NOT NULL,
	"serial" text NOT NULL,
	"push_token" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "campaigns" ADD CONSTRAINT "campaigns_business_id_businesses_id_fk" FOREIGN KEY ("business_id") REFERENCES "public"."businesses"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "card_offers" ADD CONSTRAINT "card_offers_card_id_cards_id_fk" FOREIGN KEY ("card_id") REFERENCES "public"."cards"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "card_offers" ADD CONSTRAINT "card_offers_offer_id_offers_id_fk" FOREIGN KEY ("offer_id") REFERENCES "public"."offers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cards" ADD CONSTRAINT "cards_business_id_businesses_id_fk" FOREIGN KEY ("business_id") REFERENCES "public"."businesses"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cards" ADD CONSTRAINT "cards_program_id_programs_id_fk" FOREIGN KEY ("program_id") REFERENCES "public"."programs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cards" ADD CONSTRAINT "cards_consumer_id_consumers_id_fk" FOREIGN KEY ("consumer_id") REFERENCES "public"."consumers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "devices" ADD CONSTRAINT "devices_consumer_id_consumers_id_fk" FOREIGN KEY ("consumer_id") REFERENCES "public"."consumers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "events" ADD CONSTRAINT "events_business_id_businesses_id_fk" FOREIGN KEY ("business_id") REFERENCES "public"."businesses"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "events" ADD CONSTRAINT "events_card_id_cards_id_fk" FOREIGN KEY ("card_id") REFERENCES "public"."cards"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "memberships" ADD CONSTRAINT "memberships_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "memberships" ADD CONSTRAINT "memberships_business_id_businesses_id_fk" FOREIGN KEY ("business_id") REFERENCES "public"."businesses"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "messages" ADD CONSTRAINT "messages_business_id_businesses_id_fk" FOREIGN KEY ("business_id") REFERENCES "public"."businesses"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "messages" ADD CONSTRAINT "messages_card_id_cards_id_fk" FOREIGN KEY ("card_id") REFERENCES "public"."cards"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "offers" ADD CONSTRAINT "offers_business_id_businesses_id_fk" FOREIGN KEY ("business_id") REFERENCES "public"."businesses"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "programs" ADD CONSTRAINT "programs_business_id_businesses_id_fk" FOREIGN KEY ("business_id") REFERENCES "public"."businesses"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rewards" ADD CONSTRAINT "rewards_card_id_cards_id_fk" FOREIGN KEY ("card_id") REFERENCES "public"."cards"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rewards" ADD CONSTRAINT "rewards_business_id_businesses_id_fk" FOREIGN KEY ("business_id") REFERENCES "public"."businesses"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "staff_members" ADD CONSTRAINT "staff_members_business_id_businesses_id_fk" FOREIGN KEY ("business_id") REFERENCES "public"."businesses"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tap_codes" ADD CONSTRAINT "tap_codes_tap_key_id_tap_keys_id_fk" FOREIGN KEY ("tap_key_id") REFERENCES "public"."tap_keys"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tap_keys" ADD CONSTRAINT "tap_keys_business_id_businesses_id_fk" FOREIGN KEY ("business_id") REFERENCES "public"."businesses"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tap_sessions" ADD CONSTRAINT "tap_sessions_tap_key_id_tap_keys_id_fk" FOREIGN KEY ("tap_key_id") REFERENCES "public"."tap_keys"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tap_sessions" ADD CONSTRAINT "tap_sessions_business_id_businesses_id_fk" FOREIGN KEY ("business_id") REFERENCES "public"."businesses"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "audit_business_created_idx" ON "audit_log" USING btree ("business_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "businesses_slug_key" ON "businesses" USING btree ("slug");--> statement-breakpoint
CREATE INDEX "campaigns_business_idx" ON "campaigns" USING btree ("business_id");--> statement-breakpoint
CREATE INDEX "card_offers_card_idx" ON "card_offers" USING btree ("card_id");--> statement-breakpoint
CREATE INDEX "card_offers_offer_idx" ON "card_offers" USING btree ("offer_id");--> statement-breakpoint
CREATE UNIQUE INDEX "cards_serial_key" ON "cards" USING btree ("serial");--> statement-breakpoint
CREATE UNIQUE INDEX "cards_scan_code_key" ON "cards" USING btree ("scan_code");--> statement-breakpoint
CREATE UNIQUE INDEX "cards_access_token_key" ON "cards" USING btree ("access_token");--> statement-breakpoint
CREATE UNIQUE INDEX "cards_business_consumer_key" ON "cards" USING btree ("business_id","consumer_id");--> statement-breakpoint
CREATE INDEX "cards_consumer_idx" ON "cards" USING btree ("consumer_id");--> statement-breakpoint
CREATE INDEX "cards_business_last_visit_idx" ON "cards" USING btree ("business_id","last_visit_at");--> statement-breakpoint
CREATE UNIQUE INDEX "devices_token_hash_key" ON "devices" USING btree ("token_hash");--> statement-breakpoint
CREATE INDEX "devices_consumer_idx" ON "devices" USING btree ("consumer_id");--> statement-breakpoint
CREATE INDEX "events_business_created_idx" ON "events" USING btree ("business_id","created_at");--> statement-breakpoint
CREATE INDEX "events_card_created_idx" ON "events" USING btree ("card_id","created_at");--> statement-breakpoint
CREATE INDEX "events_business_type_idx" ON "events" USING btree ("business_id","type","created_at");--> statement-breakpoint
CREATE INDEX "messages_business_created_idx" ON "messages" USING btree ("business_id","created_at");--> statement-breakpoint
CREATE INDEX "messages_card_created_idx" ON "messages" USING btree ("card_id","created_at");--> statement-breakpoint
CREATE INDEX "messages_campaign_idx" ON "messages" USING btree ("campaign_id");--> statement-breakpoint
CREATE UNIQUE INDEX "messages_dedupe_key" ON "messages" USING btree ("dedupe_key");--> statement-breakpoint
CREATE INDEX "offers_business_idx" ON "offers" USING btree ("business_id");--> statement-breakpoint
CREATE UNIQUE INDEX "programs_business_key" ON "programs" USING btree ("business_id");--> statement-breakpoint
CREATE INDEX "rewards_card_idx" ON "rewards" USING btree ("card_id");--> statement-breakpoint
CREATE INDEX "rewards_business_idx" ON "rewards" USING btree ("business_id","earned_at");--> statement-breakpoint
CREATE UNIQUE INDEX "staff_business_pin_key" ON "staff_members" USING btree ("business_id","pin_lookup");--> statement-breakpoint
CREATE INDEX "tap_codes_key_idx" ON "tap_codes" USING btree ("tap_key_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "tap_keys_public_id_key" ON "tap_keys" USING btree ("public_id");--> statement-breakpoint
CREATE INDEX "tap_keys_business_idx" ON "tap_keys" USING btree ("business_id");--> statement-breakpoint
CREATE UNIQUE INDEX "users_email_key" ON "users" USING btree ("email");--> statement-breakpoint
CREATE UNIQUE INDEX "wallet_reg_key" ON "wallet_registrations" USING btree ("device_library_id","pass_type_id","serial");--> statement-breakpoint
CREATE INDEX "wallet_reg_serial_idx" ON "wallet_registrations" USING btree ("serial");