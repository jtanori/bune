-- migration-phase: expand
CREATE TABLE "privacy_legal_holds" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"entity_type" varchar(50) NOT NULL,
	"entity_id" varchar(255) NOT NULL,
	"reason" text NOT NULL,
	"placed_by_user_id" uuid,
	"released_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "privacy_requests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid,
	"type" varchar(20) NOT NULL,
	"status" varchar(30) DEFAULT 'received' NOT NULL,
	"channel" varchar(20) DEFAULT 'account' NOT NULL,
	"subject_email" varchar(255) NOT NULL,
	"details" text,
	"response_due_at" timestamp with time zone NOT NULL,
	"execution_due_at" timestamp with time zone,
	"responded_at" timestamp with time zone,
	"response_summary" text,
	"handled_by_user_id" uuid,
	"closed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "privacy_requests_type_check" CHECK ("privacy_requests"."type" in ('access', 'rectification', 'cancellation', 'opposition')),
	CONSTRAINT "privacy_requests_status_check" CHECK ("privacy_requests"."status" in ('received', 'in_review', 'awaiting_subject', 'resolved', 'rejected', 'cancelled')),
	CONSTRAINT "privacy_requests_channel_check" CHECK ("privacy_requests"."channel" in ('account', 'email', 'admin'))
);
--> statement-breakpoint
ALTER TABLE "privacy_legal_holds" ADD CONSTRAINT "privacy_legal_holds_placed_by_user_id_users_id_fk" FOREIGN KEY ("placed_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "privacy_requests" ADD CONSTRAINT "privacy_requests_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "privacy_requests" ADD CONSTRAINT "privacy_requests_handled_by_user_id_users_id_fk" FOREIGN KEY ("handled_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_privacy_legal_holds_entity" ON "privacy_legal_holds" USING btree ("entity_type","entity_id");--> statement-breakpoint
CREATE INDEX "idx_privacy_legal_holds_active" ON "privacy_legal_holds" USING btree ("released_at");--> statement-breakpoint
CREATE INDEX "idx_privacy_requests_status_due" ON "privacy_requests" USING btree ("status","response_due_at");--> statement-breakpoint
CREATE INDEX "idx_privacy_requests_user_created" ON "privacy_requests" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE INDEX "idx_privacy_requests_created_id" ON "privacy_requests" USING btree ("created_at","id");