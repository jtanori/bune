import { db } from "../src/infrastructure/db/client";
import {
  users,
  appSettings,
  collaboratorProfiles,
  collaboratorAvailability,
  products,
  productVariants,
  inventoryLevels,
  bookingConfigs,
} from "../src/infrastructure/db/schema";
import { hashPassword } from "../src/modules/identity/password";
import { assertDemoSeedAllowed } from "../src/infrastructure/db/production-guard";
import { eq } from "drizzle-orm";
import { LOCAL_DATABASE_URL } from "../src/infrastructure/db/urls";

const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "::1", "[::1]"]);

/** True when `raw` resolves to the same local database as LOCAL_DATABASE_URL. */
function isPreservedLocalTarget(raw: string): boolean {
  try {
    const target = new URL(raw);
    const preserved = new URL(LOCAL_DATABASE_URL);
    return (
      LOOPBACK_HOSTS.has(target.hostname.toLowerCase()) &&
      LOOPBACK_HOSTS.has(preserved.hostname.toLowerCase()) &&
      target.port === preserved.port &&
      target.pathname === preserved.pathname
    );
  } catch {
    return false;
  }
}

async function seed() {
  console.log("[Seed] Starting idempotent database seed...");

  const isClean = process.argv.includes("--clean");
  if (isClean) {
    const target = process.env.DATABASE_URL;
    if (!target) {
      console.error("[Seed] --clean requires an explicit DATABASE_URL for a disposable database.");
      process.exit(1);
    }
    // Compare identity, not spelling: 127.0.0.1 and localhost reach the same
    // preserved database, so a raw-string comparison is not a guard.
    if (isPreservedLocalTarget(target) && !process.argv.includes("--allow-preserved")) {
      console.error(
        "[Seed] --clean refuses the preserved development database " +
          "(localhost:5434/commerce_bune); pass --allow-preserved only if you intend to erase it.",
      );
      process.exit(1);
    }
  }
  assertDemoSeedAllowed("[Seed]", { clean: isClean });
  if (isClean) {
    console.log("[Seed] --clean flag passed: clearing booking, catalog, and user data...");
    await db.delete(bookingConfigs);
    await db.delete(inventoryLevels);
    await db.delete(productVariants);
    await db.delete(products);
    await db.delete(collaboratorAvailability);
    await db.delete(collaboratorProfiles);
    await db.delete(users);
  }

  // 1. Seed Admin User
  // ISS-121: persist the computed hash (previously dropped) and upsert so
  // re-seeding repairs rows left with NULL password_hash by the old seed.
  const adminPasswordHash = await hashPassword("AdminPassword123!");
  const [adminUser] = await db
    .insert(users)
    .values({
      email: "admin@example.com",
      passwordHash: adminPasswordHash,
      role: "admin",
      createdAt: new Date(),
      updatedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: users.email,
      // Intentionally narrow: never touch mfa_secret/mfa_enabled/is_active.
      set: {
        passwordHash: adminPasswordHash,
        role: "admin",
        updatedAt: new Date(),
      },
    })
    .returning();

  // 1b. Seed Owner User (ISS-124). Production never runs this seed; the owner
  // is created by the claim flow or the CLI.
  const ownerPasswordHash = await hashPassword("OwnerPassword123!");
  await db
    .insert(users)
    .values({
      email: "owner@example.com",
      passwordHash: ownerPasswordHash,
      role: "owner",
      createdAt: new Date(),
      updatedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: users.email,
      set: {
        passwordHash: ownerPasswordHash,
        role: "owner",
        updatedAt: new Date(),
      },
    });

  await db.insert(appSettings).values({ key: "owner_governance", value: {} }).onConflictDoNothing();

  // 2. Seed Collaborator User & Profile
  const collabPasswordHash = await hashPassword("CollaboratorPassword123!");
  let [collabUser] = await db
    .insert(users)
    .values({
      email: "collaborator@example.com",
      passwordHash: collabPasswordHash,
      role: "collaborator",
      createdAt: new Date(),
      updatedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: users.email,
      set: {
        passwordHash: collabPasswordHash,
        role: "collaborator",
        updatedAt: new Date(),
      },
    })
    .returning();

  if (!collabUser) {
    const [existingCollab] = await db
      .select()
      .from(users)
      .where(eq(users.email, "collaborator@example.com"))
      .limit(1);
    collabUser = existingCollab!;
  }

  if (collabUser) {
    await db
      .insert(collaboratorProfiles)
      .values({
        userId: collabUser.id,
        displayName: "Dr. Alex Rivera",
        bio: "Senior Cloud Architect specializing in distributed system reliability.",
        isAcceptingBookings: true,
        createdAt: new Date(),
        updatedAt: new Date(),
      })
      .onConflictDoNothing();

    // Seed Mon-Fri 09:00 - 17:00 UTC (540 to 1020 minutes)
    for (let day = 1; day <= 5; day++) {
      await db
        .insert(collaboratorAvailability)
        .values({
          collaboratorId: collabUser.id,
          dayOfWeek: day,
          startMinutes: 540,
          endMinutes: 1020,
          createdAt: new Date(),
        })
        .onConflictDoNothing();
    }
  }

  // 2b. Seed Customer User (ISS-121: previously absent from every seed script;
  // tests/e2e/auth.spec.ts authenticates as this account)
  const customerPasswordHash = await hashPassword("CustomerPassword123!");
  await db
    .insert(users)
    .values({
      email: "customer@example.com",
      passwordHash: customerPasswordHash,
      role: "customer",
      createdAt: new Date(),
      updatedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: users.email,
      set: {
        passwordHash: customerPasswordHash,
        role: "customer",
        updatedAt: new Date(),
      },
    });

  // 3. Seed Physical Product
  let [hoodie] = await db
    .insert(products)
    .values({
      slug: "minimalist-wool-hoodie",
      title: "Minimalist Wool Hoodie",
      description: "Crafted from 100% merino wool for natural temperature regulation.",
      productType: "physical",
      isArchived: false,
      // ISS-113 demo data: public, filterable specs (E2E asserts these).
      attributes: { material: "Merino Wool", fit: "Regular" },
      createdAt: new Date(),
      updatedAt: new Date(),
    })
    .onConflictDoNothing()
    .returning();

  if (!hoodie) {
    const [found] = await db
      .select()
      .from(products)
      .where(eq(products.slug, "minimalist-wool-hoodie"))
      .limit(1);
    hoodie = found!;
  }

  if (hoodie) {
    const [variant] = await db
      .insert(productVariants)
      .values({
        productId: hoodie.id,
        sku: "HOODIE-BLK-M",
        name: "Black / Medium",
        priceInCents: 12000,
        // ISS-113 demo data: display-only sale price + logistics fields.
        // Checkout always charges priceInCents (12000), never the compare-at.
        compareAtPriceInCents: 15000,
        weightGrams: 450,
        dimensionsJson: { lengthCm: 30, widthCm: 25, heightCm: 5 },
        isActive: true,
        createdAt: new Date(),
        updatedAt: new Date(),
      })
      .onConflictDoNothing()
      .returning();

    if (variant) {
      await db
        .insert(inventoryLevels)
        .values({
          variantId: variant.id,
          totalStock: 50,
          availableStock: 50,
          reservedStock: 0,
          updatedAt: new Date(),
        })
        .onConflictDoNothing();
    }
  }

  // 4. Seed Booking Product (1-on-1 Architecture Consultation)
  let [bookingProduct] = await db
    .insert(products)
    .values({
      slug: "1-on-1-architecture-consultation",
      title: "1-on-1 Architecture Consultation",
      description:
        "Deep-dive session with a principal architect to review infrastructure and resilience.",
      productType: "booking",
      isArchived: false,
      // ISS-113 demo data: deliberately lacks `material` so catalog attribute
      // filtering (E2E) can discriminate between the two seeded products.
      attributes: { format: "Video call" },
      createdAt: new Date(),
      updatedAt: new Date(),
    })
    .onConflictDoNothing()
    .returning();

  if (!bookingProduct) {
    const [found] = await db
      .select()
      .from(products)
      .where(eq(products.slug, "1-on-1-architecture-consultation"))
      .limit(1);
    bookingProduct = found!;
  }

  if (bookingProduct) {
    const [var30] = await db
      .insert(productVariants)
      .values({
        productId: bookingProduct.id,
        sku: "CONSULT-30M",
        name: "30-Minute Consultation",
        priceInCents: 7500,
        isActive: true,
        createdAt: new Date(),
        updatedAt: new Date(),
      })
      .onConflictDoNothing()
      .returning();

    if (var30) {
      await db
        .insert(bookingConfigs)
        .values({
          variantId: var30.id,
          durationMinutes: 30,
          bufferMinutes: 0,
          assigneeMode: "any",
          createdAt: new Date(),
        })
        .onConflictDoNothing();
    }
  }

  console.log("[Seed] Database seed completed successfully.");
}

seed().catch((err) => {
  console.error("[Seed] Fatal error:", err);
  process.exit(1);
});
