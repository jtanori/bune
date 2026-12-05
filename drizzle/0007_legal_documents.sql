-- migration-phase: expand
CREATE TABLE "legal_document_versions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"document_id" uuid NOT NULL,
	"version" integer NOT NULL,
	"status" varchar(20) NOT NULL,
	"title" text NOT NULL,
	"summary" text NOT NULL,
	"sections" jsonb NOT NULL,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"reviewed_by" uuid,
	"reviewed_at" timestamp with time zone,
	CONSTRAINT "legal_document_versions_document_version_unique" UNIQUE("document_id","version"),
	CONSTRAINT "legal_document_versions_version_positive" CHECK ("legal_document_versions"."version" > 0),
	CONSTRAINT "legal_document_versions_status_check" CHECK ("legal_document_versions"."status" in ('draft', 'published', 'archived')),
	CONSTRAINT "legal_document_versions_sections_array" CHECK (jsonb_typeof("legal_document_versions"."sections") = 'array')
);
--> statement-breakpoint
CREATE TABLE "legal_documents" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"document_key" varchar(80) NOT NULL,
	"pack" varchar(80) NOT NULL,
	"locale" varchar(20) NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"status" varchar(20) DEFAULT 'draft' NOT NULL,
	"title" text NOT NULL,
	"summary" text NOT NULL,
	"sections" jsonb NOT NULL,
	"required_identity_fields" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"last_reviewed_at" timestamp with time zone,
	"reviewed_by" uuid,
	"updated_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "legal_documents_key_pack_locale_unique" UNIQUE("document_key","pack","locale"),
	CONSTRAINT "legal_documents_version_positive" CHECK ("legal_documents"."version" > 0),
	CONSTRAINT "legal_documents_status_check" CHECK ("legal_documents"."status" in ('draft', 'published', 'archived')),
	CONSTRAINT "legal_documents_sections_array" CHECK (jsonb_typeof("legal_documents"."sections") = 'array'),
	CONSTRAINT "legal_documents_fields_array" CHECK (jsonb_typeof("legal_documents"."required_identity_fields") = 'array')
);
--> statement-breakpoint
CREATE TABLE "legal_settings" (
	"id" integer PRIMARY KEY DEFAULT 1 NOT NULL,
	"compliance_mode" varchar(10) DEFAULT 'demo' NOT NULL,
	"jurisdiction_packs" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"legal_name" text,
	"trade_name" text,
	"tax_id" text,
	"address_line1" text,
	"address_line2" text,
	"city" text,
	"state" text,
	"postal_code" text,
	"country" text,
	"phone" text,
	"contact_email" text,
	"privacy_email" text,
	"arco_email" text,
	"website" text,
	"consumer_authority" text,
	"consumer_authority_url" text,
	"updated_by" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "legal_settings_singleton" CHECK ("legal_settings"."id" = 1),
	CONSTRAINT "legal_settings_mode_check" CHECK ("legal_settings"."compliance_mode" in ('demo', 'live')),
	CONSTRAINT "legal_settings_packs_array" CHECK (jsonb_typeof("legal_settings"."jurisdiction_packs") = 'array')
);
--> statement-breakpoint
ALTER TABLE "legal_document_versions" ADD CONSTRAINT "legal_document_versions_document_id_legal_documents_id_fk" FOREIGN KEY ("document_id") REFERENCES "public"."legal_documents"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "legal_documents" ADD CONSTRAINT "legal_documents_reviewed_by_users_id_fk" FOREIGN KEY ("reviewed_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "legal_documents" ADD CONSTRAINT "legal_documents_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "legal_settings" ADD CONSTRAINT "legal_settings_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
--> statement-breakpoint
-- Drizzle has no trigger DSL. These additive guards enforce ADR-032 history
-- immutability at the database boundary, including direct SQL clients.
CREATE FUNCTION "reject_legal_version_mutation"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'legal document versions are append-only' USING ERRCODE = '55000';
END;
$$;
--> statement-breakpoint
CREATE TRIGGER "legal_versions_no_update_delete"
BEFORE UPDATE OR DELETE ON "legal_document_versions"
FOR EACH ROW EXECUTE FUNCTION "reject_legal_version_mutation"();
--> statement-breakpoint
CREATE TRIGGER "legal_versions_no_truncate"
BEFORE TRUNCATE ON "legal_document_versions"
FOR EACH STATEMENT EXECUTE FUNCTION "reject_legal_version_mutation"();
