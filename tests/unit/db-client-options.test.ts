import { describe, expect, it } from "vitest";
import { resolveDatabaseClientOptions } from "@/infrastructure/db/client-options";
import { LOCAL_DATABASE_URL } from "@/infrastructure/db/urls";

const POOLED =
  "postgresql://user:pass@ep-cool-darkness-123456-pooler.us-east-1.aws.neon.tech/commerce?sslmode=require";
const DIRECT =
  "postgresql://user:pass@ep-cool-darkness-123456.us-east-1.aws.neon.tech/commerce?sslmode=require";

describe("Unit: postgres client options (DBM-AC-03/04)", () => {
  it("uses a single connection on Vercel and five locally", () => {
    expect(resolveDatabaseClientOptions(POOLED, { VERCEL: "1" }).max).toBe(1);
    expect(resolveDatabaseClientOptions(POOLED, {}).max).toBe(5);
  });

  it("disables prepared statements for pooled URLs only", () => {
    expect(resolveDatabaseClientOptions(POOLED, {}).prepare).toBe(false);
    expect(resolveDatabaseClientOptions(DIRECT, {}).prepare).toBe(true);
    expect(resolveDatabaseClientOptions(LOCAL_DATABASE_URL, {}).prepare).toBe(true);
  });

  it("keeps bounded idle and connect timeouts", () => {
    const options = resolveDatabaseClientOptions(POOLED, {});
    expect(options.idle_timeout).toBe(20);
    expect(options.connect_timeout).toBe(10);
  });
});
