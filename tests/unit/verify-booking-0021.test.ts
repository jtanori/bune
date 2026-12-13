import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { verifyBooking0021 } from "../../scripts/deploy/verify-booking-0021";

const roots: string[] = [];

function candidateWithJournal(entries: { idx: number; tag: string }[]): string {
  const root = mkdtempSync(path.join(tmpdir(), "booking-0021-"));
  roots.push(root);
  const meta = path.join(root, "drizzle", "meta");
  mkdirSync(meta, { recursive: true });
  writeFileSync(path.join(meta, "_journal.json"), JSON.stringify({ entries }));
  return root;
}

afterAll(() => {
  for (const root of roots) rmSync(root, { recursive: true, force: true });
});

describe("Unit: booking 0021 release verifier", () => {
  it("skips a product-only candidate that excludes the contract", async () => {
    const root = candidateWithJournal([{ idx: 21, tag: "0021_product_variant_sku_lower_unique" }]);
    await expect(verifyBooking0021(root)).resolves.toBeUndefined();
  });
});
