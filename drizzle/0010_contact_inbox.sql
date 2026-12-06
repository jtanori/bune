-- migration-phase: expand
CREATE TABLE "contact_messages" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" varchar(200) NOT NULL,
	"email" varchar(255) NOT NULL,
	"subject" varchar(200),
	"order_number" varchar(100),
	"body" text NOT NULL,
	"status" varchar(20) DEFAULT 'open' NOT NULL,
	"notification_status" varchar(20) DEFAULT 'pending' NOT NULL,
	"notification_error" text,
	"notified_at" timestamp with time zone,
	"handled_by_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "contact_messages_status_check" CHECK ("contact_messages"."status" in ('open', 'read', 'replied', 'spam')),
	CONSTRAINT "contact_messages_notification_status_check" CHECK ("contact_messages"."notification_status" in ('pending', 'notified', 'failed', 'skipped'))
);
--> statement-breakpoint
ALTER TABLE "contact_messages" ADD CONSTRAINT "contact_messages_handled_by_user_id_users_id_fk" FOREIGN KEY ("handled_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_contact_messages_status_created" ON "contact_messages" USING btree ("status","created_at");--> statement-breakpoint
CREATE INDEX "idx_contact_messages_email" ON "contact_messages" USING btree ("email");