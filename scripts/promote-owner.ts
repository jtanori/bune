#!/usr/bin/env npx tsx
/**
 * Break-glass owner promotion/demotion for operators with direct database access.
 * The primary Vercel-safe path is the in-app /[locale]/owner-setup claim flow.
 *
 *   npx tsx scripts/promote-owner.ts owner@example.com --confirm
 *   npx tsx scripts/promote-owner.ts owner@example.com --demote --confirm
 *
 * Uses the direct/unpooled migration URL (ISS-123), never the runtime pooler.
 * Never accepts or creates a password.
 */
import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import { eq } from "drizzle-orm";
import * as schema from "../src/infrastructure/db/schema";
import { users } from "../src/infrastructure/db/schema";
import { migrationDatabaseUrl } from "../src/infrastructure/db/urls";
import {
  changeUserRole,
  OwnerGovernanceError,
  type Database,
} from "../src/modules/authorization/owner-governance";

function usage(): never {
  console.error("Usage: npx tsx scripts/promote-owner.ts <email> [--demote] --confirm");
  process.exit(1);
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const email = args.find((arg) => !arg.startsWith("--"));
  const confirm = args.includes("--confirm");
  const demote = args.includes("--demote");

  if (!email || !confirm) usage();

  const connection = postgres(migrationDatabaseUrl(), {
    max: 1,
    connect_timeout: 10,
    onnotice: () => {},
  });
  const database = drizzle(connection, { schema }) as Database;

  try {
    const [target] = await database
      .select()
      .from(users)
      .where(eq(users.email, email.toLowerCase().trim()))
      .limit(1);

    if (!target) {
      console.error(`No user found with email '${email}'.`);
      process.exit(1);
    }
    if (!target.isActive) {
      console.error(`User '${email}' is inactive; refusing to change the role.`);
      process.exit(1);
    }

    const result = await changeUserRole(
      {
        actorUserId: null,
        actorRole: "system",
        targetUserId: target.id,
        nextRole: demote ? "admin" : "owner",
        action: demote ? "owner.cli_demote" : "owner.cli_promote",
      },
      database,
    );

    if (result.changed) {
      console.log(`✓ ${target.email}: ${result.previousRole} -> ${demote ? "admin" : "owner"}`);
    } else {
      console.log(`✓ ${target.email} is already '${demote ? "admin" : "owner"}' (no-op).`);
    }
  } catch (error) {
    if (error instanceof OwnerGovernanceError) {
      console.error(`Refused: ${error.message}`);
      process.exit(1);
    }
    throw error;
  } finally {
    await connection.end();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
