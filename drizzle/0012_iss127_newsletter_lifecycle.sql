-- migration-phase: expand
-- ISS-127: newsletter lifecycle + consent audit + shared DB-backed limiter.
--
-- Additive only (expand phase): every new column is nullable or has a default,
-- so the previous application version keeps working during a rolling deploy and
-- a code rollback needs no schema rollback. The backfill at the end rewrites no
-- email and deletes no row; it only fills the new lifecycle columns on rows that
-- predate them.
CREATE TABLE "rate_limit_buckets" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"key" varchar(255) NOT NULL,
	"window_start" timestamp with time zone NOT NULL,
	"count" integer DEFAULT 0 NOT NULL,
	"expires_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "contact_messages" ADD COLUMN "consent_version" varchar(255);--> statement-breakpoint
ALTER TABLE "contact_messages" ADD COLUMN "privacy_accepted_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "contact_messages" ADD COLUMN "acknowledgment_status" varchar(20) DEFAULT 'pending' NOT NULL;--> statement-breakpoint
ALTER TABLE "contact_messages" ADD COLUMN "acknowledgment_sent_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "newsletter_subscribers" ADD COLUMN "status" varchar(20) DEFAULT 'subscribed' NOT NULL;--> statement-breakpoint
ALTER TABLE "newsletter_subscribers" ADD COLUMN "consent_version" varchar(255);--> statement-breakpoint
ALTER TABLE "newsletter_subscribers" ADD COLUMN "subscribed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "newsletter_subscribers" ADD COLUMN "unsubscribed_at" timestamp with time zone;--> statement-breakpoint
CREATE UNIQUE INDEX "idx_rate_limit_buckets_key_window" ON "rate_limit_buckets" USING btree ("key","window_start");--> statement-breakpoint
CREATE INDEX "idx_rate_limit_buckets_expires" ON "rate_limit_buckets" USING btree ("expires_at");--> statement-breakpoint
CREATE INDEX "idx_newsletter_status_created_id" ON "newsletter_subscribers" USING btree ("status","created_at","id");--> statement-breakpoint
ALTER TABLE "contact_messages" ADD CONSTRAINT "contact_messages_acknowledgment_status_check" CHECK ("contact_messages"."acknowledgment_status" in ('pending', 'sent', 'failed', 'disabled'));--> statement-breakpoint
ALTER TABLE "newsletter_subscribers" ADD CONSTRAINT "newsletter_subscribers_status_check" CHECK ("newsletter_subscribers"."status" in ('subscribed', 'unsubscribed'));

-- Backfill (expand): rows captured before consent existed stay `subscribed`
-- and are labelled `legacy` so the audit can tell an explicit acceptance from
-- a grandfathered one. `subscribed_at` mirrors `created_at`.
UPDATE "newsletter_subscribers"
SET "status" = 'subscribed',
    "subscribed_at" = "created_at",
    "consent_version" = COALESCE("consent_version", 'legacy')
WHERE "subscribed_at" IS NULL OR "consent_version" IS NULL;--> statement-breakpoint
