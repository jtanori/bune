-- migration-phase: expand
-- Nullable legacy consent; no acceptance is inferred or backfilled. Settings CAS starts at 1.
ALTER TABLE "legal_settings" ADD COLUMN "revision" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "privacy_version" varchar(255);--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "terms_version" varchar(255);--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "consent_accepted_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "legal_settings" ADD CONSTRAINT "legal_settings_revision_positive" CHECK ("legal_settings"."revision" > 0);
