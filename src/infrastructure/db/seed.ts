import postgres from "postgres";
import { hashPassword } from "../../modules/identity/password";
import { assertDemoSeedAllowed } from "./production-guard";
import { postgresJsConnectionString } from "./urls";

// Deterministic IDs so re-seeding is idempotent and tests can reference rows.
const IDS = {
  admin: "11111111-1111-4111-8111-111111111111",
  owner: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  customer: "22222222-2222-4222-8222-222222222222",
  catApparel: "33333333-3333-4333-8333-333333333333",
  catDigital: "44444444-4444-4444-8444-444444444444",
  prodHoodie: "55555555-5555-4555-8555-555555555555",
  varHoodieS: "77777777-7777-4777-8777-777777777777",
  varHoodieM: "88888888-8888-4888-8888-888888888888",
  varHoodieL: "99999999-9999-4999-8999-999999999999",
} as const;

export async function runSeeds(): Promise<void> {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error("[db:seed] DATABASE_URL is required; refusing to seed a default database.");
  }
  assertDemoSeedAllowed("[db:seed]");
  console.log("[db:seed] connecting to database...");
  const sql = postgres(postgresJsConnectionString(connectionString), {
    max: 1,
    onnotice: () => {},
  });

  try {
    console.log("[db:seed] seeding initial users...");
    const adminPasswordHash = await hashPassword("AdminSecret123!");
    const ownerPasswordHash = await hashPassword("OwnerPassword123!");
    const customerPasswordHash = await hashPassword("CustomerSecret123!");

    await sql`
      INSERT INTO users (id, email, password_hash, role, is_active)
      VALUES
        (${IDS.admin}, 'admin@commerce.local', ${adminPasswordHash}, 'admin', true),
        (${IDS.owner}, 'owner@commerce.local', ${ownerPasswordHash}, 'owner', true),
        (${IDS.customer}, 'customer@commerce.local', ${customerPasswordHash}, 'customer', true)
      ON CONFLICT (email) DO UPDATE SET
        password_hash = EXCLUDED.password_hash,
        role = EXCLUDED.role;
    `;

    // The owner-governance lock row must exist before any owner mutation.
    await sql`
      INSERT INTO app_settings (key, value)
      VALUES ('owner_governance', '{}'::jsonb)
      ON CONFLICT (key) DO NOTHING;
    `;

    console.log("[db:seed] seeding categories...");
    await sql`
      INSERT INTO categories (id, name, slug, description)
      VALUES
        (${IDS.catApparel}, 'Apparel', 'apparel', 'Clothing and fashion essentials'),
        (${IDS.catDigital}, 'Digital Reports', 'digital-reports', 'In-depth digital analyses and assessments')
      ON CONFLICT (slug) DO NOTHING;
    `;

    console.log("[db:seed] seeding products & variants...");
    await sql`
      INSERT INTO products (id, title, slug, description, category_id)
      VALUES
        (${IDS.prodHoodie}, 'Classic Commerce Hoodie', 'classic-hoodie', 'Premium cotton fleece pullover hoodie.', ${IDS.catApparel})
      ON CONFLICT (slug) DO NOTHING;
    `;

    await sql`
      INSERT INTO product_variants (id, product_id, sku, name, price_in_cents, currency)
      VALUES
        (${IDS.varHoodieS}, ${IDS.prodHoodie}, 'HOODIE-S', 'Small', 5900, 'USD'),
        (${IDS.varHoodieM}, ${IDS.prodHoodie}, 'HOODIE-M', 'Medium', 5900, 'USD'),
        (${IDS.varHoodieL}, ${IDS.prodHoodie}, 'HOODIE-L', 'Large', 5900, 'USD')
      ON CONFLICT (sku) DO NOTHING;
    `;

    console.log("[db:seed] seeding inventory levels...");
    await sql`
      INSERT INTO inventory_levels (variant_id, total_stock, reserved_stock, available_stock)
      VALUES
        (${IDS.varHoodieS}, 50, 0, 50),
        (${IDS.varHoodieM}, 50, 0, 50),
        (${IDS.varHoodieL}, 50, 0, 50)
      ON CONFLICT (variant_id) DO UPDATE SET
        total_stock = EXCLUDED.total_stock,
        available_stock = EXCLUDED.available_stock;
    `;

    console.log("[db:seed] database seeded successfully");
  } finally {
    await sql.end();
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  runSeeds().catch(() => {
    console.error("[db:seed] seed failed");
    process.exit(1);
  });
}
