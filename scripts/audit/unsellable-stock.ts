/**
 * Report variants whose sellable stock is zero while their recorded total is
 * not — the fingerprint of the dashboard product-create bug (DASHBOARD-AUDIT
 * C-02a, fixed in ISS-170).
 *
 *   npx tsx --conditions=react-server scripts/audit/unsellable-stock.ts
 *   npx tsx --conditions=react-server scripts/audit/unsellable-stock.ts --json
 *
 * READ-ONLY BY DESIGN. It prints candidates and exits 0 either way.
 *
 * Why it does not repair anything: `available_stock = 0` with
 * `total_stock > 0` is *usually* this bug, but not always. A fully reserved
 * product looks identical, and the two want opposite actions — one needs stock
 * restored, the other needs nothing. Guessing would silently oversell. The
 * operator decides per row, and the script's job is to make the set small
 * enough to decide.
 *
 * Distinguishing hint printed with each row: `reserved_stock`. When
 * reserved is 0 and total > 0, nothing has been allocated, so the row is
 * almost certainly this bug. When reserved > 0, investigate first.
 */
import { db } from "../../src/infrastructure/db/client";
import { inventoryLevels, productVariants, products } from "../../src/infrastructure/db/schema";
import { and, eq, gt } from "drizzle-orm";

interface Candidate {
  variantId: string;
  sku: string;
  productSlug: string;
  totalStock: number;
  reservedStock: number;
  availableStock: number;
}

async function main() {
  const asJson = process.argv.includes("--json");

  const rows = await db
    .select({
      variantId: productVariants.id,
      sku: productVariants.sku,
      productSlug: products.slug,
      totalStock: inventoryLevels.totalStock,
      reservedStock: inventoryLevels.reservedStock,
      availableStock: inventoryLevels.availableStock,
    })
    .from(inventoryLevels)
    .innerJoin(productVariants, eq(productVariants.id, inventoryLevels.variantId))
    .innerJoin(products, eq(products.id, productVariants.productId))
    .where(
      and(
        gt(inventoryLevels.totalStock, 0),
        eq(inventoryLevels.availableStock, 0),
      ),
    )
    .orderBy(products.slug);

  const candidates: Candidate[] = rows.map((r) => ({ ...r }));
  const likelyBug = candidates.filter((c) => c.reservedStock === 0);
  const investigate = candidates.filter((c) => c.reservedStock > 0);

  if (asJson) {
    console.log(JSON.stringify({ candidates, likelyBug, investigate }, null, 2));
    return;
  }

  console.log(`unsellable-stock: ${candidates.length} candidate(s)`);
  console.log(
    `  ${likelyBug.length} with reserved_stock = 0 — almost certainly the C-02a bug\n` +
      `  ${investigate.length} with reserved_stock > 0 — investigate before touching\n`,
  );

  for (const c of candidates) {
    const verdict = c.reservedStock === 0 ? "C-02a" : "check reservations";
    console.log(
      `  ${c.productSlug} / ${c.sku}: total=${c.totalStock} reserved=${c.reservedStock} available=${c.availableStock}  [${verdict}]`,
    );
  }

  if (candidates.length > 0) {
    console.log(
      "\nTo repair a row, set available = total - reserved from the admin inventory\n" +
        "screen (or `adjustStock(variantId, total - reserved)`). Do not bulk-repair:\n" +
        "the two classes want opposite actions.",
    );
  }
}

// tsx compiles this file as CommonJS, where top-level await is unavailable.
void main();
