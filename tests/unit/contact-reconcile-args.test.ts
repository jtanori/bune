import { describe, expect, it } from "vitest";
import { parseReconcileArgs } from "../../scripts/reconcile-contact-delivery-args";

const ID = "11111111-1111-4111-8111-111111111111";
const ACTOR = "22222222-2222-4222-8222-222222222222";
const env = { DATABASE_URL: "postgres://user:pass@db.example.com:5432/app" };
const base = [
  "--id",
  ID,
  "--actor-id",
  ACTOR,
  "--notification",
  "not_delivered",
  "--acknowledgment",
  "unchanged",
  "--confirm-provider-checked",
  "--confirm-workers-stopped",
];

describe("Unit: reconciliation CLI arguments", () => {
  it("parses valid arguments with omitted attempt ids", () => {
    expect(parseReconcileArgs(base, env)).toEqual({
      id: ID,
      actorId: ACTOR,
      notification: "not_delivered",
      acknowledgment: "unchanged",
      attemptId: null,
      acknowledgmentAttemptId: null,
    });
  });

  it("accepts explicit attempt ids", () => {
    const attempt = "33333333-3333-4333-8333-333333333333";
    expect(
      parseReconcileArgs(
        [...base, "--attempt-id", attempt, "--acknowledgment-attempt-id", attempt],
        env,
      ),
    ).toMatchObject({ attemptId: attempt, acknowledgmentAttemptId: attempt });
  });

  it("rejects an attempt-id flag with no operand", () => {
    expect(() => parseReconcileArgs([...base, "--attempt-id"], env)).toThrow(
      /--attempt-id requires an operand/,
    );
    // The argument error wins over the connection guard.
    expect(() =>
      parseReconcileArgs([...base, "--attempt-id"], {
        DATABASE_URL: "postgres://user:pass@localhost:5433/app",
      }),
    ).toThrow(/--attempt-id requires an operand/);
  });

  it("rejects an attempt-id flag followed by another flag", () => {
    expect(() =>
      parseReconcileArgs([...base, "--attempt-id", "--acknowledgment-attempt-id", ID], env),
    ).toThrow(/--attempt-id requires an operand/);
  });

  it("rejects an invalid attempt id before any database lookup", () => {
    expect(() => parseReconcileArgs([...base, "--attempt-id", "not-a-uuid"], env)).toThrow(
      /--attempt-id must be a UUID/,
    );
  });

  it("requires the provider and worker confirmations", () => {
    expect(() =>
      parseReconcileArgs(
        base.filter((value) => value !== "--confirm-workers-stopped"),
        env,
      ),
    ).toThrow(/--confirm-workers-stopped/);
  });

  it("requires an explicit database URL", () => {
    expect(() => parseReconcileArgs(base, {})).toThrow(/DATABASE_URL is required/);
  });

  it("refuses localhost unless the disposable-database flag is explicit", () => {
    const local = { DATABASE_URL: "postgres://user:pass@localhost:5433/app" };
    expect(() => parseReconcileArgs(base, local)).toThrow(/Refusing a localhost database/);
    expect(parseReconcileArgs([...base, "--allow-local"], local).id).toBe(ID);
  });
});
