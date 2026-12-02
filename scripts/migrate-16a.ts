import { sql } from "../src/infrastructure/db/client";

async function migrate16a() {
  console.log("==> Running Batch 16a DDL migrations...");

  // 1. If user_role enum exists in PG, add 'collaborator' value safely
  await sql.unsafe(
    `
    DO $$
    BEGIN
      IF EXISTS (SELECT 1 FROM pg_type WHERE typname = 'user_role') THEN
        BEGIN
          ALTER TYPE user_role ADD VALUE IF NOT EXISTS 'collaborator';
        EXCEPTION WHEN duplicate_object THEN
          NULL;
        END;
      END IF;
    END$$;
    `,
    [],
    { prepare: false }
  );

  // 2. Add product_type to products and assigned_to_user_id to orders
  await sql.unsafe(
    `
    ALTER TABLE products ADD COLUMN IF NOT EXISTS product_type TEXT NOT NULL DEFAULT 'physical';
    ALTER TABLE orders ADD COLUMN IF NOT EXISTS assigned_to_user_id UUID REFERENCES users(id) ON DELETE SET NULL;
    `,
    [],
    { prepare: false }
  );

  // 3. Create collaborator_profiles, collaborator_availability, availability_exceptions, booking_configs, bookings
  await sql.unsafe(
    `
    CREATE TABLE IF NOT EXISTS collaborator_profiles (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id UUID NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
      display_name TEXT NOT NULL,
      bio TEXT,
      timezone TEXT NOT NULL DEFAULT 'America/New_York',
      is_accepting_bookings BOOLEAN NOT NULL DEFAULT true,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS collaborator_availability (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      collaborator_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      day_of_week INTEGER NOT NULL,
      start_minutes INTEGER NOT NULL,
      end_minutes INTEGER NOT NULL,
      is_active BOOLEAN NOT NULL DEFAULT true,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS availability_exceptions (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      collaborator_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      starts_at TIMESTAMPTZ NOT NULL,
      ends_at TIMESTAMPTZ NOT NULL,
      type TEXT NOT NULL DEFAULT 'blocked',
      reason TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS booking_configs (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      variant_id UUID NOT NULL UNIQUE REFERENCES product_variants(id) ON DELETE CASCADE,
      duration_minutes INTEGER NOT NULL DEFAULT 30,
      buffer_minutes INTEGER NOT NULL DEFAULT 0,
      assignee_mode TEXT NOT NULL DEFAULT 'any',
      collaborator_id UUID REFERENCES users(id) ON DELETE SET NULL,
      max_advance_days INTEGER NOT NULL DEFAULT 14,
      min_lead_hours INTEGER NOT NULL DEFAULT 4,
      reschedule_cutoff_hours INTEGER NOT NULL DEFAULT 24,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS bookings (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      booking_number TEXT NOT NULL UNIQUE,
      order_id UUID REFERENCES orders(id) ON DELETE SET NULL,
      order_item_id UUID REFERENCES order_items(id) ON DELETE SET NULL,
      variant_id UUID REFERENCES product_variants(id) ON DELETE SET NULL,
      user_id UUID REFERENCES users(id) ON DELETE SET NULL,
      customer_email TEXT,
      customer_name TEXT,
      collaborator_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      scheduled_start_at TIMESTAMPTZ NOT NULL,
      scheduled_end_at TIMESTAMPTZ NOT NULL,
      duration_minutes INTEGER NOT NULL DEFAULT 30,
      status TEXT NOT NULL DEFAULT 'pending',
      meeting_provider TEXT NOT NULL DEFAULT 'jitsi',
      meeting_room_name TEXT,
      meeting_url TEXT,
      voice_only_url TEXT,
      customer_notes TEXT,
      collaborator_notes TEXT,
      cancelled_by TEXT,
      cancel_reason TEXT,
      rescheduled_from_id UUID,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    `,
    [],
    { prepare: false }
  );

  console.log("✓ Batch 16a DDL migrations applied successfully.");
  process.exit(0);
}

migrate16a().catch((err) => {
  console.error("Migration 16a failed:", err);
  process.exit(1);
});
