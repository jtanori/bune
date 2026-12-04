import { defineConfig } from "drizzle-kit";
import { migrationDatabaseUrl } from "./src/infrastructure/db/urls";

export default defineConfig({
  schema: "./src/infrastructure/db/schema.ts",
  out: "./drizzle",
  dialect: "postgresql",
  dbCredentials: {
    // Drizzle Kit (generate/studio) uses the direct endpoint, never the
    // pooled runtime URL (ADR-029).
    url: migrationDatabaseUrl(),
  },
  verbose: false,
  strict: true,
});
