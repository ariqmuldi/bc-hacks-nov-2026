CREATE TABLE "referrals" (
	"id" text PRIMARY KEY NOT NULL,
	"business_id" text NOT NULL,
	"referrer_card_id" text NOT NULL,
	"friend_card_id" text NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"friend_stamps" integer NOT NULL,
	"referrer_stamps" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"settled_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "cards" ADD COLUMN "referral_code" text DEFAULT upper(substr(md5(random()::text || clock_timestamp()::text), 1, 10)) NOT NULL;--> statement-breakpoint
ALTER TABLE "programs" ADD COLUMN "referrals_enabled" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "programs" ADD COLUMN "referral_friend_stamps" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "programs" ADD COLUMN "referral_referrer_stamps" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "referrals" ADD CONSTRAINT "referrals_business_id_businesses_id_fk" FOREIGN KEY ("business_id") REFERENCES "public"."businesses"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "referrals" ADD CONSTRAINT "referrals_referrer_card_id_cards_id_fk" FOREIGN KEY ("referrer_card_id") REFERENCES "public"."cards"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "referrals" ADD CONSTRAINT "referrals_friend_card_id_cards_id_fk" FOREIGN KEY ("friend_card_id") REFERENCES "public"."cards"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "referrals_friend_card_key" ON "referrals" USING btree ("friend_card_id");--> statement-breakpoint
CREATE INDEX "referrals_referrer_idx" ON "referrals" USING btree ("referrer_card_id","settled_at");--> statement-breakpoint
CREATE INDEX "referrals_business_idx" ON "referrals" USING btree ("business_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "cards_referral_code_key" ON "cards" USING btree ("referral_code");