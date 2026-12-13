import { describe, it, expect } from "vitest";
import { sql, db } from "@/infrastructure/db/client";
import { users, products, productVariants, inventoryLevels } from "@/infrastructure/db/schema";
import { eq } from "drizzle-orm";

describe("Database Real Integration Test (PostgreSQL)", () => {
  it("connects to real database and returns database name", async () => {
    const result = await sql`SELECT current_database() as db_name, current_user as user_name`;
    const configured = process.env.DATABASE_URL
      ? new URL(process.env.DATABASE_URL).pathname.replace(/^\//, "")
      : "commerce_bune";
    expect(result[0]?.db_name).toBe(configured);
    expect(result[0]?.user_name).toBe("commerce");
  });

  it("verifies seeded admin and customer users exist in users table", async () => {
    const admin = await db.query.users.findFirst({
      where: eq(users.email, "admin@commerce.local"),
    });
    expect(admin).toBeDefined();
    expect(admin?.role).toBe("admin");

    const customer = await db.query.users.findFirst({
      where: eq(users.email, "customer@commerce.local"),
    });
    expect(customer).toBeDefined();
    expect(customer?.role).toBe("customer");
  });

  it("verifies products, variants and inventory relations exist", async () => {
    const product = await db.query.products.findFirst({
      where: eq(products.slug, "classic-hoodie"),
      with: { variants: true },
    });
    expect(product).toBeDefined();
    expect(product?.variants.length).toBeGreaterThan(0);

    const variant = product?.variants[0];
    expect(variant).toBeDefined();

    const inventory = await db.query.inventoryLevels.findFirst({
      where: eq(inventoryLevels.variantId, variant!.id),
    });
    expect(inventory).toBeDefined();
    expect(inventory?.totalStock).toBeGreaterThan(0);
    expect(inventory?.availableStock).toBeGreaterThan(0);
  });

  it("verifies integer minor units price representation (not floating point)", async () => {
    const variant = await db.query.productVariants.findFirst({
      where: eq(productVariants.sku, "HOODIE-M"),
    });
    expect(variant).toBeDefined();
    expect(Number.isInteger(variant?.priceInCents)).toBe(true);
    expect(variant?.priceInCents).toBe(5900); // $59.00 stored as 5900
  });
});
