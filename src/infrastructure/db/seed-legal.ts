import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import * as schema from "./schema";
import { migrationDatabaseUrl } from "./urls";
import { seedLegalDefaults } from "../../modules/compliance/seed";

/** Deliberate CLI operation using the direct URL; safe on existing production data. */
export async function runLegalSeeds() {
  const client = postgres(migrationDatabaseUrl(), {
    max: 1,
    connect_timeout: 10,
    onnotice: () => {},
  });
  try {
    const result = await seedLegalDefaults(drizzle(client, { schema }));
    console.log(
      `[db:seed:legal] inserted ${result.settingsInserted} settings row(s), ${result.documentsInserted} draft document(s)`,
    );
    return result;
  } finally {
    await client.end();
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  runLegalSeeds().catch(() => {
    console.error("[db:seed:legal] failed; verify the direct database URL and applied migrations");
    process.exitCode = 1;
  });
}
