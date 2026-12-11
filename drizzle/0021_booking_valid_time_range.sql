-- migration-phase: contract
-- Behaviorally contract: old builds do not map overlap rejections to booking_conflict.
-- ISS-156 follow-up: make active-booking overlap prevention a database invariant.
-- The local 0019 RLS contract remains staged and is not part of this migration.
CREATE EXTENSION IF NOT EXISTS btree_gist;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM bookings
    WHERE scheduled_end_at <= scheduled_start_at
  ) THEN
    RAISE EXCEPTION 'bookings contain invalid time windows; remediate before applying 0021';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM (
      SELECT scheduled_start_at,
        max(scheduled_end_at) OVER (
          PARTITION BY collaborator_id
          ORDER BY scheduled_start_at, id
          ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING
        ) AS prior_latest_end
      FROM bookings
      WHERE status IN ('pending', 'confirmed')
    ) active_bookings
    WHERE active_bookings.prior_latest_end > active_bookings.scheduled_start_at
  ) THEN
    RAISE EXCEPTION 'active bookings overlap; remediate before applying 0021';
  END IF;
END
$$;

ALTER TABLE "bookings"
  ADD CONSTRAINT "bookings_valid_time_range"
  CHECK ("scheduled_end_at" > "scheduled_start_at");

ALTER TABLE "bookings"
  ADD CONSTRAINT "bookings_no_overlapping_active_collaborator"
  EXCLUDE USING gist (
    "collaborator_id" WITH =,
    tstzrange("scheduled_start_at", "scheduled_end_at", '[)') WITH &&
  )
  WHERE ("status" IN ('pending', 'confirmed'));
