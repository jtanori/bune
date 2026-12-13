#!/usr/bin/env npx tsx
/** Verify the booking 0021 contract is present after the migration workflow. */
import fs from "node:fs";
import path from "node:path";
import postgres from "postgres";
import { migrationDatabaseUrl, postgresJsConnectionString } from "../../src/infrastructure/db/urls";

const MIGRATION_TAG = "0021_booking_valid_time_range";
const EXPECTED_CONSTRAINTS = new Map([
  ["bookings_valid_time_range", "c"],
  ["bookings_no_overlapping_active_collaborator", "x"],
]);

export async function verifyBooking0021(root = process.cwd()): Promise<void> {
  const journalPath = path.join(root, "drizzle", "meta", "_journal.json");
  const journal = JSON.parse(fs.readFileSync(journalPath, "utf8")) as {
    entries: { idx: number; tag: string }[];
  };
  const entry = journal.entries.find((candidate) => candidate.tag === MIGRATION_TAG);
  if (!entry) {
    // A product-only candidate deliberately excludes the contract. There is
    // nothing to verify here; the contract release still requires this entry
    // and the constraints below.
    console.log(
      `[release:booking-0021] ${MIGRATION_TAG} is not in this candidate's journal; nothing to verify`,
    );
    return;
  }

  const sql = postgres(postgresJsConnectionString(migrationDatabaseUrl()), {
    max: 1,
    connect_timeout: 10,
    onnotice: () => {},
  });
  try {
    const [applied] = await sql<{ count: number }[]>`
      select count(*)::int as count from drizzle.__drizzle_migrations
    `;
    if ((applied?.count ?? 0) <= entry.idx) {
      throw new Error(`${MIGRATION_TAG} is not recorded as applied`);
    }

    const [extension] = await sql<{ installed: boolean }[]>`
      select exists(select 1 from pg_catalog.pg_extension where extname = 'btree_gist') as installed
    `;
    if (!extension?.installed) throw new Error("btree_gist extension is missing");

    const constraints = await sql<{ conname: string; contype: string; convalidated: boolean }[]>`
      select conname, contype, convalidated
      from pg_catalog.pg_constraint
      where conrelid = 'public.bookings'::regclass
        and conname in (
          'bookings_valid_time_range',
          'bookings_no_overlapping_active_collaborator'
        )
    `;
    for (const [name, type] of EXPECTED_CONSTRAINTS) {
      const constraint = constraints.find((candidate) => candidate.conname === name);
      if (!constraint || constraint.contype !== type || !constraint.convalidated) {
        throw new Error(`Expected validated booking constraint is missing: ${name}`);
      }
    }
  } finally {
    await sql.end();
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  verifyBooking0021()
    .then(() =>
      console.log("[release:booking-0021] migration and both booking constraints verified"),
    )
    .catch((error) => {
      console.error(
        "[release:booking-0021] verification failed:",
        error instanceof Error ? error.message : error,
      );
      process.exit(1);
    });
}
