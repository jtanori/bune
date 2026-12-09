-- migration-phase: expand
ALTER TABLE "privacy_requests" ADD COLUMN "rectification_target_type" varchar(20);--> statement-breakpoint
ALTER TABLE "privacy_requests" ADD COLUMN "rectification_target_id" uuid;--> statement-breakpoint
ALTER TABLE "privacy_requests" ADD COLUMN "rectification_fields" jsonb;--> statement-breakpoint
ALTER TABLE "privacy_requests" ADD COLUMN "rectified_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "privacy_requests" ADD CONSTRAINT "privacy_requests_rectification_target_check" CHECK ("privacy_requests"."rectification_target_type" in ('order', 'booking') or "privacy_requests"."rectification_target_type" is null);