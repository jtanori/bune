import {
  pgTable,
  text,
  uuid,
  varchar,
  timestamp,
  integer,
  boolean,
  jsonb,
  unique,
  index,
  uniqueIndex,
  check,
  primaryKey,
  type AnyPgColumn,
} from "drizzle-orm/pg-core";
import { relations, sql } from "drizzle-orm";

const timestamps = {
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
};

// ---------------------------------------------------------------------------
// 1. Identity & RBAC
// ---------------------------------------------------------------------------
export const users = pgTable(
  "users",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    email: varchar("email", { length: 255 }).notNull().unique(),
    passwordHash: varchar("password_hash", { length: 255 }),
    role: varchar("role", { length: 50 }).notNull().default("customer"),
    isActive: boolean("is_active").notNull().default(true),
    mfaSecret: varchar("mfa_secret", { length: 255 }),
    mfaEnabled: boolean("mfa_enabled").notNull().default(false),
    // ISS-163: set only after a token sent to the address is confirmed. The
    // newsletter/export ownership rules depend on this, never on the typed email.
    emailVerifiedAt: timestamp("email_verified_at", { withTimezone: true }),
    ...timestamps,
  },
  (table) => [
    check("users_role_check", sql`${table.role} in ('customer', 'collaborator', 'admin', 'owner')`),
    // Admin browse order is (created_at desc, id desc); role-filtered lists
    // (customers) share the suffix. Measured for #144 / ISS-217, ADR-039.
    index("idx_users_created_id").on(table.createdAt, table.id),
    index("idx_users_role_created_id").on(table.role, table.createdAt, table.id),
  ],
);

export const sessions = pgTable(
  "sessions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    token: varchar("token", { length: 255 }).notNull().unique(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("idx_sessions_token").on(table.token)],
);

/**
 * Durable key/value settings. `owner_governance` is the advisory lock row for
 * owner mutations (ISS-124): every owner change locks it FOR UPDATE and
 * re-checks the active owner count.
 */
export const appSettings = pgTable("app_settings", {
  key: varchar("key", { length: 100 }).primaryKey(),
  value: jsonb("value").$type<Record<string, unknown>>().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/**
 * Administrative audit trail (ISS-124). No update/delete action is exposed.
 * Contract migration 0013 adds non-superuser mutation guards; the actor FK may
 * still be nulled by user deletion. Owners/superusers can bypass these guards,
 * so independent audit export and least-privilege grants remain necessary.
 */
export const adminAuditLog = pgTable(
  "admin_audit_log",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    actorUserId: uuid("actor_user_id").references(() => users.id, { onDelete: "set null" }),
    action: varchar("action", { length: 100 }).notNull(),
    entityType: varchar("entity_type", { length: 100 }).notNull(),
    entityId: varchar("entity_id", { length: 255 }),
    before: jsonb("before").$type<Record<string, unknown> | null>(),
    after: jsonb("after").$type<Record<string, unknown> | null>(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("idx_admin_audit_log_created").on(table.createdAt),
    index("idx_admin_audit_log_entity").on(table.entityType, table.entityId),
    index("idx_admin_audit_log_actor").on(table.actorUserId),
  ],
);

// ---------------------------------------------------------------------------
// Legal content (ISS-125/126 / ADR-032). Owner-only audited writes and public reads.
// ---------------------------------------------------------------------------
export const legalSettings = pgTable(
  "legal_settings",
  {
    id: integer("id").primaryKey().default(1),
    // CAS token for identity and jurisdiction edits; never a client-authored value.
    revision: integer("revision").notNull().default(1),
    complianceMode: varchar("compliance_mode", { length: 10 })
      .$type<"demo" | "live">()
      .notNull()
      .default("demo"),
    jurisdictionPacks: jsonb("jurisdiction_packs").$type<string[]>().notNull().default([]),
    legalName: text("legal_name"),
    tradeName: text("trade_name"),
    taxId: text("tax_id"),
    addressLine1: text("address_line1"),
    addressLine2: text("address_line2"),
    city: text("city"),
    state: text("state"),
    postalCode: text("postal_code"),
    country: text("country"),
    phone: text("phone"),
    contactEmail: text("contact_email"),
    privacyEmail: text("privacy_email"),
    arcoEmail: text("arco_email"),
    website: text("website"),
    consumerAuthority: text("consumer_authority"),
    consumerAuthorityUrl: text("consumer_authority_url"),
    updatedBy: uuid("updated_by").references(() => users.id, { onDelete: "set null" }),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    // PK alone would allow id=2: this CHECK makes the row a true singleton.
    check("legal_settings_singleton", sql`${table.id} = 1`),
    check("legal_settings_revision_positive", sql`${table.revision} > 0`),
    check("legal_settings_mode_check", sql`${table.complianceMode} in ('demo', 'live')`),
    check("legal_settings_packs_array", sql`jsonb_typeof(${table.jurisdictionPacks}) = 'array'`),
  ],
);

export const legalDocuments = pgTable(
  "legal_documents",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    documentKey: varchar("document_key", { length: 80 }).notNull(),
    pack: varchar("pack", { length: 80 }).notNull(),
    locale: varchar("locale", { length: 20 }).notNull(),
    version: integer("version").notNull().default(1),
    status: varchar("status", { length: 20 })
      .$type<"draft" | "published" | "archived">()
      .notNull()
      .default("draft"),
    title: text("title").notNull(),
    summary: text("summary").notNull(),
    sections: jsonb("sections")
      .$type<Array<{ id: string; title: string; body: string }>>()
      .notNull(),
    requiredIdentityFields: jsonb("required_identity_fields")
      .$type<string[]>()
      .notNull()
      .default([]),
    lastReviewedAt: timestamp("last_reviewed_at", { withTimezone: true }),
    reviewedBy: uuid("reviewed_by").references(() => users.id, { onDelete: "set null" }),
    updatedBy: uuid("updated_by").references(() => users.id, { onDelete: "set null" }),
    ...timestamps,
  },
  (table) => [
    unique("legal_documents_key_pack_locale_unique").on(
      table.documentKey,
      table.pack,
      table.locale,
    ),
    check("legal_documents_version_positive", sql`${table.version} > 0`),
    check(
      "legal_documents_status_check",
      sql`${table.status} in ('draft', 'published', 'archived')`,
    ),
    check("legal_documents_sections_array", sql`jsonb_typeof(${table.sections}) = 'array'`),
    check(
      "legal_documents_fields_array",
      sql`jsonb_typeof(${table.requiredIdentityFields}) = 'array'`,
    ),
  ],
);

/**
 * Publish/review snapshots and archive boundaries are immutable. Restoring a
 * draft cannot reactivate history before the latest archive. Migration 0007 installs mutation
 * guards (Drizzle cannot describe triggers); FKs never cascade history away.
 * User IDs are retained as audit identifiers, not mutable ON DELETE SET NULL
 * references, so account removal cannot rewrite an accepted legal version.
 */
export const legalDocumentVersions = pgTable(
  "legal_document_versions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    documentId: uuid("document_id")
      .notNull()
      .references(() => legalDocuments.id, { onDelete: "restrict" }),
    version: integer("version").notNull(),
    status: varchar("status", { length: 20 }).$type<"draft" | "published" | "archived">().notNull(),
    title: text("title").notNull(),
    summary: text("summary").notNull(),
    sections: jsonb("sections")
      .$type<Array<{ id: string; title: string; body: string }>>()
      .notNull(),
    createdBy: uuid("created_by"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    reviewedBy: uuid("reviewed_by"),
    reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
  },
  (table) => [
    unique("legal_document_versions_document_version_unique").on(table.documentId, table.version),
    check("legal_document_versions_version_positive", sql`${table.version} > 0`),
    check(
      "legal_document_versions_status_check",
      sql`${table.status} in ('draft', 'published', 'archived')`,
    ),
    check("legal_document_versions_sections_array", sql`jsonb_typeof(${table.sections}) = 'array'`),
  ],
);

// ---------------------------------------------------------------------------
// 2. Catalog & Products
// ---------------------------------------------------------------------------
export const categories = pgTable(
  "categories",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    name: varchar("name", { length: 255 }).notNull(),
    slug: varchar("slug", { length: 255 }).notNull().unique(),
    description: text("description"),
    parentId: uuid("parent_id").references((): AnyPgColumn => categories.id, {
      onDelete: "set null",
    }),
    isActive: boolean("is_active").notNull().default(true),
    sortOrder: integer("sort_order").notNull().default(0),
    ...timestamps,
  },
  (table) => [
    index("idx_categories_parent").on(table.parentId),
    index("idx_categories_active_sort").on(table.isActive, table.sortOrder),
  ],
);

export const products = pgTable(
  "products",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    categoryId: uuid("category_id").references(() => categories.id, {
      onDelete: "set null",
    }),
    title: varchar("title", { length: 255 }).notNull(),
    slug: varchar("slug", { length: 255 }).notNull().unique(),
    description: text("description"),
    productType: text("product_type").notNull().default("physical"),
    isArchived: boolean("is_archived").notNull().default(false),
    metadata: jsonb("metadata").$type<Record<string, unknown>>().notNull().default({}),
    // Public, customer-facing, filterable product specs (ISS-113). Distinct from
    // `metadata` (internal/operational) — see docs/domains/catalog-inventory.md.
    attributes: jsonb("attributes").$type<Record<string, string>>().notNull().default({}),
    ...timestamps,
  },
  (table) => [
    index("idx_products_category").on(table.categoryId),
    index("idx_products_slug").on(table.slug),
    // Browse order (created_at desc, id desc). The type index deliberately
    // omits is_archived so the equality prefix (product_type) still provides
    // the sort order for type-filtered lists; archived is a post-filter.
    // Measured for #144 / ISS-217, ADR-039.
    index("idx_products_created_id").on(table.createdAt, table.id),
    index("idx_products_type_created_id").on(table.productType, table.createdAt, table.id),
  ],
);

export const productVariants = pgTable(
  "product_variants",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    productId: uuid("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "cascade" }),
    sku: varchar("sku", { length: 100 }).notNull().unique(),
    name: varchar("name", { length: 255 }).notNull(),
    priceInCents: integer("price_in_cents").notNull(),
    currency: varchar("currency", { length: 3 }).notNull().default("USD"),
    // Sale pricing (ISS-113): display-only "was" price. Checkout and providers
    // always charge `priceInCents`; this column never feeds money movement.
    compareAtPriceInCents: integer("compare_at_price_in_cents"),
    // Physical logistics (ISS-113): reserved for future carrier integrations.
    weightGrams: integer("weight_grams"),
    dimensionsJson: jsonb("dimensions_json").$type<Record<string, number> | null>(),
    options: jsonb("options").$type<Record<string, string>>().notNull().default({}),
    isActive: boolean("is_active").notNull().default(true),
    ...timestamps,
  },
  (table) => [
    index("idx_product_variants_product").on(table.productId),
    index("idx_product_variants_sku").on(table.sku),
    // SKUs are matched case-insensitively by the import upsert classifier, so
    // the database must enforce the same uniqueness under concurrency.
    uniqueIndex("idx_product_variants_sku_lower").on(sql`lower(${table.sku})`),
    // Inventory browse orders by (sku asc, id asc); measured for #144, ADR-039.
    index("idx_product_variants_sku_id").on(table.sku, table.id),
  ],
);

export const productImages = pgTable(
  "product_images",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    productId: uuid("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "cascade" }),
    url: text("url").notNull(),
    altText: varchar("alt_text", { length: 255 }),
    sortOrder: integer("sort_order").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("idx_product_images_product_sort").on(table.productId, table.sortOrder)],
);

// Purchase-time customizations (ISS-115): per-item personalization/add-ons that
// do not create separate inventory SKUs ("Engraving Text", "Gift Wrap (+$5.00)").
// Distinct from `products.attributes` (public specs), `product_variants.options`
// (SKU-defining axes) and `products.metadata` (internal) — see
// docs/domains/catalog-inventory.md. Price deltas live ONLY on value rows and
// are always computed server-side, never from client input.
export const productOptions = pgTable(
  "product_options",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    productId: uuid("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "cascade" }),
    name: varchar("name", { length: 255 }).notNull(),
    // "select" | "text" | "checkbox" — kept as text like products.product_type;
    // the union is enforced in src/modules/catalog/types.ts (zod).
    type: text("type").notNull(),
    required: boolean("required").notNull().default(false),
    sortOrder: integer("sort_order").notNull().default(0),
    ...timestamps,
  },
  (table) => [index("idx_product_options_product").on(table.productId)],
);

export const productOptionValues = pgTable(
  "product_option_values",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    optionId: uuid("option_id")
      .notNull()
      .references(() => productOptions.id, { onDelete: "cascade" }),
    value: varchar("value", { length: 255 }).notNull(),
    priceDeltaInCents: integer("price_delta_in_cents").notNull().default(0),
    sortOrder: integer("sort_order").notNull().default(0),
    ...timestamps,
  },
  (table) => [index("idx_product_option_values_option").on(table.optionId)],
);

// ---------------------------------------------------------------------------
// 3. Inventory
// ---------------------------------------------------------------------------
export const inventoryLevels = pgTable(
  "inventory_levels",
  {
    variantId: uuid("variant_id")
      .primaryKey()
      .references(() => productVariants.id, { onDelete: "cascade" }),
    totalStock: integer("total_stock").notNull().default(0),
    reservedStock: integer("reserved_stock").notNull().default(0),
    availableStock: integer("available_stock").notNull().default(0),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("idx_inventory_variant").on(table.variantId)],
);

// ---------------------------------------------------------------------------
// 4. Cart
// ---------------------------------------------------------------------------
export const carts = pgTable(
  "carts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id").references(() => users.id, { onDelete: "cascade" }),
    guestSessionId: varchar("guest_session_id", { length: 255 }),
    currency: varchar("currency", { length: 3 }).notNull().default("USD"),
    ...timestamps,
  },
  (table) => [
    index("idx_carts_user").on(table.userId),
    index("idx_carts_guest").on(table.guestSessionId),
  ],
);

export const cartItems = pgTable(
  "cart_items",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    cartId: uuid("cart_id")
      .notNull()
      .references(() => carts.id, { onDelete: "cascade" }),
    variantId: uuid("variant_id")
      .notNull()
      .references(() => productVariants.id, { onDelete: "cascade" }),
    quantity: integer("quantity").notNull().default(1),
    // Purchase-time customization selections (ISS-115), keyed by option id:
    // `{ "<optionId>": { valueId } | { text } }`. Written only after
    // server-side validation against product_options/product_option_values;
    // the same variant with different selections is stored as separate rows.
    selectedOptions: jsonb("selected_options")
      .notNull()
      .default({})
      .$type<Record<string, { valueId: string } | { text: string }>>(),
    ...timestamps,
  },
  (table) => [
    index("idx_cart_items_cart").on(table.cartId),
    index("idx_cart_items_variant").on(table.variantId),
  ],
);

// ---------------------------------------------------------------------------
// 5. Orders, Addresses & Payment Records
// ---------------------------------------------------------------------------
export const orders = pgTable(
  "orders",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orderNumber: varchar("order_number", { length: 100 }).notNull().unique(),
    userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
    assignedToUserId: uuid("assigned_to_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    guestEmail: varchar("guest_email", { length: 255 }),
    status: varchar("status", { length: 50 }).notNull().default("pending_payment"),
    currency: varchar("currency", { length: 3 }).notNull().default("USD"),
    subtotalInCents: integer("subtotal_in_cents").notNull(),
    taxInCents: integer("tax_in_cents").notNull().default(0),
    shippingInCents: integer("shipping_in_cents").notNull().default(0),
    totalInCents: integer("total_in_cents").notNull(),
    idempotencyKey: varchar("idempotency_key", { length: 255 }).unique(),
    // ISS-126: server-resolved acceptance snapshot. Nullable only for legacy/internal
    // orders; never backfill consent or change it on an idempotent replay.
    privacyVersion: varchar("privacy_version", { length: 255 }),
    termsVersion: varchar("terms_version", { length: 255 }),
    consentAcceptedAt: timestamp("consent_accepted_at", { withTimezone: true }),
    metadata: jsonb("metadata").$type<Record<string, unknown>>().notNull().default({}),
    ...timestamps,
  },
  (table) => [
    index("idx_orders_user").on(table.userId),
    index("idx_orders_number").on(table.orderNumber),
    // Admin browse order (created_at desc, id desc); status-filtered lists
    // share the suffix. Measured for #144 / ISS-217, ADR-039.
    index("idx_orders_created_id").on(table.createdAt, table.id),
    index("idx_orders_status_created_id").on(table.status, table.createdAt, table.id),
  ],
);

export const orderItems = pgTable(
  "order_items",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orderId: uuid("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "cascade" }),
    variantId: uuid("variant_id").references(() => productVariants.id, {
      onDelete: "set null",
    }),
    productTitle: varchar("product_title", { length: 255 }).notNull(),
    variantName: varchar("variant_name", { length: 255 }).notNull(),
    sku: varchar("sku", { length: 100 }).notNull(),
    unitPriceInCents: integer("unit_price_in_cents").notNull(),
    quantity: integer("quantity").notNull(),
    totalPriceInCents: integer("total_price_in_cents").notNull(),
    // Immutable purchase-time customization snapshot (ISS-115): resolved
    // option names, purchased labels/text and the server-computed price
    // deltas frozen at checkout time. unitPriceInCents already includes the
    // per-unit deltas, so unit * quantity === totalPriceInCents holds.
    optionsSnapshot: jsonb("options_snapshot").notNull().default([]).$type<
      Array<{
        optionId: string;
        optionName: string;
        valueType: string;
        valueLabel?: string;
        text?: string;
        priceDeltaInCents: number;
      }>
    >(),
  },
  (table) => [index("idx_order_items_order").on(table.orderId)],
);

export const orderAddresses = pgTable(
  "order_addresses",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orderId: uuid("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "cascade" }),
    type: varchar("type", { length: 50 }).notNull(),
    fullName: varchar("full_name", { length: 255 }).notNull(),
    line1: varchar("line1", { length: 255 }).notNull(),
    line2: varchar("line2", { length: 255 }),
    city: varchar("city", { length: 100 }).notNull(),
    state: varchar("state", { length: 100 }).notNull(),
    postalCode: varchar("postal_code", { length: 20 }).notNull(),
    country: varchar("country", { length: 2 }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("idx_order_addresses_order").on(table.orderId)],
);

export const payments = pgTable(
  "payments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orderId: uuid("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "cascade" }),
    provider: varchar("provider", { length: 50 }).notNull(),
    externalId: varchar("external_id", { length: 255 }).notNull().unique(),
    status: varchar("status", { length: 50 }).notNull(),
    amountInCents: integer("amount_in_cents").notNull(),
    currency: varchar("currency", { length: 3 }).notNull(),
    payload: jsonb("payload").$type<Record<string, unknown>>().notNull().default({}),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("idx_payments_order").on(table.orderId)],
);

export const processedWebhookEvents = pgTable(
  "processed_webhook_events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    provider: varchar("provider", { length: 50 }).notNull(),
    eventId: varchar("event_id", { length: 255 }).notNull(),
    eventType: varchar("event_type", { length: 100 }).notNull(),
    payload: jsonb("payload").$type<Record<string, unknown>>().notNull(),
    processedAt: timestamp("processed_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    unique("uq_webhook_provider_event").on(table.provider, table.eventId),
    index("idx_webhook_events_key").on(table.provider, table.eventId),
  ],
);

// ---------------------------------------------------------------------------
// 6. Background Jobs & Deliverables
// ---------------------------------------------------------------------------
export const jobs = pgTable(
  "jobs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    queue: varchar("queue", { length: 100 }).notNull(),
    name: varchar("name", { length: 255 }).notNull(),
    status: varchar("status", { length: 50 }).notNull().default("pending"),
    payload: jsonb("payload").$type<Record<string, unknown>>().notNull(),
    result: jsonb("result").$type<Record<string, unknown>>(),
    attempts: integer("attempts").notNull().default(0),
    maxAttempts: integer("max_attempts").notNull().default(3),
    lastError: text("last_error"),
    scheduledAt: timestamp("scheduled_at", { withTimezone: true }).notNull().defaultNow(),
    lockedAt: timestamp("locked_at", { withTimezone: true }),
    ...timestamps,
  },
  (table) => [
    index("idx_jobs_queue_status").on(table.queue, table.status),
    // Admin browse order (created_at desc, id desc); the failed list filters
    // status and shares the suffix (queue stays a post-filter). Measured for
    // #144 / ISS-217, ADR-039.
    index("idx_jobs_created_id").on(table.createdAt, table.id),
    index("idx_jobs_status_created_id").on(table.status, table.createdAt, table.id),
  ],
);

export const deliverables = pgTable(
  "deliverables",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orderId: uuid("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "cascade" }),
    userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
    title: varchar("title", { length: 255 }).notNull(),
    storagePath: varchar("storage_path", { length: 500 }).notNull(),
    contentType: varchar("content_type", { length: 100 }).notNull().default("application/pdf"),
    fileSize: integer("file_size").notNull(),
    metadata: jsonb("metadata").$type<Record<string, unknown>>().notNull().default({}),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("idx_deliverables_order").on(table.orderId),
    index("idx_deliverables_user").on(table.userId),
    // Admin browse order (created_at desc, id desc); measured for #144, ADR-039.
    index("idx_deliverables_created_id").on(table.createdAt, table.id),
  ],
);

// ---------------------------------------------------------------------------
// Relations
// ---------------------------------------------------------------------------
export const usersRelations = relations(users, ({ many }) => ({
  sessions: many(sessions),
  carts: many(carts),
  orders: many(orders),
}));

export const sessionsRelations = relations(sessions, ({ one }) => ({
  user: one(users, { fields: [sessions.userId], references: [users.id] }),
}));

export const productsRelations = relations(products, ({ one, many }) => ({
  category: one(categories, { fields: [products.categoryId], references: [categories.id] }),
  variants: many(productVariants),
  images: many(productImages),
  options: many(productOptions),
}));

export const productOptionsRelations = relations(productOptions, ({ one, many }) => ({
  product: one(products, { fields: [productOptions.productId], references: [products.id] }),
  values: many(productOptionValues),
}));

export const productOptionValuesRelations = relations(productOptionValues, ({ one }) => ({
  option: one(productOptions, {
    fields: [productOptionValues.optionId],
    references: [productOptions.id],
  }),
}));

export const productImagesRelations = relations(productImages, ({ one }) => ({
  product: one(products, { fields: [productImages.productId], references: [products.id] }),
}));

export const productVariantsRelations = relations(productVariants, ({ one, many }) => ({
  product: one(products, { fields: [productVariants.productId], references: [products.id] }),
  inventoryLevel: one(inventoryLevels, {
    fields: [productVariants.id],
    references: [inventoryLevels.variantId],
  }),
  cartItems: many(cartItems),
}));

export const inventoryLevelsRelations = relations(inventoryLevels, ({ one }) => ({
  variant: one(productVariants, {
    fields: [inventoryLevels.variantId],
    references: [productVariants.id],
  }),
}));

export const cartsRelations = relations(carts, ({ one, many }) => ({
  user: one(users, { fields: [carts.userId], references: [users.id] }),
  items: many(cartItems),
}));

export const cartItemsRelations = relations(cartItems, ({ one }) => ({
  cart: one(carts, { fields: [cartItems.cartId], references: [carts.id] }),
  variant: one(productVariants, {
    fields: [cartItems.variantId],
    references: [productVariants.id],
  }),
}));

export const ordersRelations = relations(orders, ({ one, many }) => ({
  user: one(users, { fields: [orders.userId], references: [users.id] }),
  items: many(orderItems),
  addresses: many(orderAddresses),
  payments: many(payments),
}));

export const orderItemsRelations = relations(orderItems, ({ one }) => ({
  order: one(orders, { fields: [orderItems.orderId], references: [orders.id] }),
  variant: one(productVariants, {
    fields: [orderItems.variantId],
    references: [productVariants.id],
  }),
}));

export const orderAddressesRelations = relations(orderAddresses, ({ one }) => ({
  order: one(orders, { fields: [orderAddresses.orderId], references: [orders.id] }),
}));

export const paymentsRelations = relations(payments, ({ one }) => ({
  order: one(orders, { fields: [payments.orderId], references: [orders.id] }),
}));

// ---------------------------------------------------------------------------
// 7. Booking & Collaborator Portal
// ---------------------------------------------------------------------------
export const collaboratorProfiles = pgTable(
  "collaborator_profiles",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .unique()
      .references(() => users.id, { onDelete: "cascade" }),
    displayName: text("display_name").notNull(),
    bio: text("bio"),
    timezone: text("timezone").notNull().default("America/New_York"),
    isAcceptingBookings: boolean("is_accepting_bookings").notNull().default(true),
    ...timestamps,
  },
  (table) => [index("idx_collaborator_profiles_accepting").on(table.isAcceptingBookings)],
);

export const collaboratorAvailability = pgTable(
  "collaborator_availability",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    collaboratorId: uuid("collaborator_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    dayOfWeek: integer("day_of_week").notNull(),
    startMinutes: integer("start_minutes").notNull(),
    endMinutes: integer("end_minutes").notNull(),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("idx_collab_availability_collab_day").on(table.collaboratorId, table.dayOfWeek),
  ],
);

export const availabilityExceptions = pgTable(
  "availability_exceptions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    collaboratorId: uuid("collaborator_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    startsAt: timestamp("starts_at", { withTimezone: true }).notNull(),
    endsAt: timestamp("ends_at", { withTimezone: true }).notNull(),
    type: text("type").notNull().default("blocked"),
    reason: text("reason"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("idx_availability_exceptions_collab_start").on(table.collaboratorId, table.startsAt),
  ],
);

export const bookingConfigs = pgTable(
  "booking_configs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    variantId: uuid("variant_id")
      .notNull()
      .unique()
      .references(() => productVariants.id, { onDelete: "cascade" }),
    durationMinutes: integer("duration_minutes").notNull().default(30),
    bufferMinutes: integer("buffer_minutes").notNull().default(0),
    assigneeMode: text("assignee_mode").notNull().default("any"),
    collaboratorId: uuid("collaborator_id").references(() => users.id, { onDelete: "set null" }),
    maxAdvanceDays: integer("max_advance_days").notNull().default(14),
    minLeadHours: integer("min_lead_hours").notNull().default(4),
    rescheduleCutoffHours: integer("reschedule_cutoff_hours").notNull().default(24),
    ...timestamps,
  },
  (table) => [index("idx_booking_configs_collaborator").on(table.collaboratorId)],
);

export const bookings = pgTable(
  "bookings",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    bookingNumber: text("booking_number").notNull().unique(),
    orderId: uuid("order_id").references(() => orders.id, { onDelete: "set null" }),
    orderItemId: uuid("order_item_id").references(() => orderItems.id, { onDelete: "set null" }),
    variantId: uuid("variant_id").references(() => productVariants.id, { onDelete: "set null" }),
    userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
    customerEmail: text("customer_email"),
    customerName: text("customer_name"),
    collaboratorId: uuid("collaborator_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    scheduledStartAt: timestamp("scheduled_start_at", { withTimezone: true }).notNull(),
    scheduledEndAt: timestamp("scheduled_end_at", { withTimezone: true }).notNull(),
    durationMinutes: integer("duration_minutes").notNull().default(30),
    status: text("status").notNull().default("pending"),
    meetingProvider: text("meeting_provider").notNull().default("jitsi"),
    meetingRoomName: text("meeting_room_name"),
    meetingUrl: text("meeting_url"),
    voiceOnlyUrl: text("voice_only_url"),
    customerNotes: text("customer_notes"),
    collaboratorNotes: text("collaborator_notes"),
    cancelledBy: text("cancelled_by"),
    cancelReason: text("cancel_reason"),
    rescheduledFromId: uuid("rescheduled_from_id"),
    reminder24hSentAt: timestamp("reminder_24h_sent_at", { withTimezone: true }),
    reminder1hSentAt: timestamp("reminder_1h_sent_at", { withTimezone: true }),
    ...timestamps,
  },
  (table) => [
    check("bookings_valid_time_range", sql`${table.scheduledEndAt} > ${table.scheduledStartAt}`),
    // PostgreSQL exclusion constraint is maintained in 0021 because Drizzle
    // does not currently model EXCLUDE constraints.
    index("idx_bookings_user").on(table.userId),
    index("idx_bookings_customer_email").on(table.customerEmail),
    index("idx_bookings_collaborator_start").on(table.collaboratorId, table.scheduledStartAt),
    index("idx_bookings_status_start").on(table.status, table.scheduledStartAt),
    index("idx_bookings_order").on(table.orderId),
    // Sessions browse orders by (scheduled_start_at, id) ascending or
    // descending; a two-column index serves both directions. Measured for
    // #144 / ISS-217, ADR-039.
    index("idx_bookings_start_id").on(table.scheduledStartAt, table.id),
  ],
);

// ---------------------------------------------------------------------------
// 12. Marketing (ISS-114)
// ---------------------------------------------------------------------------
// Contact inbox (ISS-167). Persist-first: a submission is stored before the
// store is notified, so a mail outage costs a notification and never the
// enquiry itself (STOREFRONT-AUDIT F-S01). The row is the record of truth for
// `/admin/contact`; delivery state is tracked separately because it is
// best-effort and may be retried.
export const contactMessages = pgTable(
  "contact_messages",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    name: varchar("name", { length: 200 }).notNull(),
    email: varchar("email", { length: 255 }).notNull(),
    subject: varchar("subject", { length: 200 }),
    orderNumber: varchar("order_number", { length: 100 }),
    body: text("body").notNull(),
    // open -> read -> replied | spam. Only a staff member moves a row; spam is
    // excluded from the default list and never notifies the store.
    status: varchar("status", { length: 20 }).notNull().default("open"),
    // notified | failed | skipped (spam / honeypot never notify).
    notificationStatus: varchar("notification_status", { length: 20 }).notNull().default("pending"),
    notificationError: text("notification_error"),
    // Retry claim stays set when delivery is uncertain; an operator must reconcile it.
    notificationAttemptId: uuid("notification_attempt_id"),
    notificationAttemptStartedAt: timestamp("notification_attempt_started_at", {
      withTimezone: true,
    }),
    notifiedAt: timestamp("notified_at", { withTimezone: true }),
    // ISS-127 Phase D: which legal privacy version the visitor accepted and
    // when. Nullable only for rows stored before consent was required; the
    // service rejects submissions that arrive without consent.
    consentVersion: varchar("consent_version", { length: 255 }),
    privacyAcceptedAt: timestamp("privacy_accepted_at", { withTimezone: true }),
    // Customer acknowledgment (ISS-127 AC-08): pending | sent | failed |
    // disabled. Tracked separately from the staff notification because the two
    // emails have independent deliverability.
    acknowledgmentStatus: varchar("acknowledgment_status", { length: 20 })
      .notNull()
      .default("pending"),
    acknowledgmentAttemptId: uuid("acknowledgment_attempt_id"),
    acknowledgmentAttemptStartedAt: timestamp("acknowledgment_attempt_started_at", {
      withTimezone: true,
    }),
    acknowledgmentSentAt: timestamp("acknowledgment_sent_at", { withTimezone: true }),
    handledByUserId: uuid("handled_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    // ISS-175: staff assignment is separate from the last actor who changed
    // status. Both are nullable; an unassigned message has no owner.
    assignedToUserId: uuid("assigned_to_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    firstRepliedAt: timestamp("first_replied_at", { withTimezone: true }),
    ...timestamps,
  },
  (table) => [
    check(
      "contact_messages_status_check",
      sql`${table.status} in ('open', 'read', 'replied', 'spam')`,
    ),
    check(
      "contact_messages_notification_status_check",
      sql`${table.notificationStatus} in ('pending', 'notified', 'failed', 'skipped')`,
    ),
    check(
      "contact_messages_acknowledgment_status_check",
      sql`${table.acknowledgmentStatus} in ('pending', 'sent', 'failed', 'disabled')`,
    ),
    index("idx_contact_messages_status_created").on(table.status, table.createdAt),
    // The inbox adds the unique id tie-break so the index provides the full
    // browse order (created_at desc, id desc) per status. Measured for #144,
    // ADR-039.
    index("idx_contact_messages_status_created_id").on(table.status, table.createdAt, table.id),
    index("idx_contact_messages_email").on(table.email),
    index("idx_contact_messages_assigned").on(table.assignedToUserId, table.createdAt),
  ],
);

/**
 * Staff replies and internal notes (ISS-175). A reply is emailed and carries the
 * provider message id; an internal note is never emailed and has no `sent_at`.
 * Rows cascade with the message so deletion remains a single hard delete.
 */
export const contactMessageReplies = pgTable(
  "contact_message_replies",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    messageId: uuid("message_id")
      .notNull()
      .references(() => contactMessages.id, { onDelete: "cascade" }),
    authorUserId: uuid("author_user_id").references(() => users.id, { onDelete: "set null" }),
    body: text("body").notNull(),
    isInternalNote: boolean("is_internal_note").notNull().default(false),
    sentAt: timestamp("sent_at", { withTimezone: true }),
    providerMessageId: varchar("provider_message_id", { length: 255 }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("idx_contact_message_replies_message").on(table.messageId, table.createdAt),
    index("idx_contact_message_replies_author").on(table.authorUserId),
  ],
);

/** Free-form inbox labels (ISS-175). Composite primary key prevents duplicates. */
export const contactMessageTags = pgTable(
  "contact_message_tags",
  {
    messageId: uuid("message_id")
      .notNull()
      .references(() => contactMessages.id, { onDelete: "cascade" }),
    tag: varchar("tag", { length: 50 }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    primaryKey({ columns: [table.messageId, table.tag] }),
    index("idx_contact_message_tags_tag").on(table.tag, table.createdAt),
  ],
);

// Newsletter lead capture. Duplicate protection is enforced at the DB level via
// a case-insensitive unique index on lower(email); the app normalizes to
// lowercase before insert, so the index is a backstop rather than the sole guard.
//
// ISS-127 Phase B adds the lifecycle columns so opt-out can be honored and
// consent can be proven: a subscriber is either `subscribed` or `unsubscribed`,
// never deleted, and every transition carries the legal version it was made
// under. `subscribed_at`/`unsubscribed_at` are the audit trail; `created_at`
// and `updated_at` keep their original meaning.
export const newsletterSubscribers = pgTable(
  "newsletter_subscribers",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    email: varchar("email", { length: 255 }).notNull(),
    source: varchar("source", { length: 100 }).notNull().default("footer"),
    status: varchar("status", { length: 20 }).notNull().default("subscribed"),
    // Legal privacy version accepted at subscribe time (ISS-125 bundle id), or
    // the literal `legacy` for rows that predate consent capture.
    consentVersion: varchar("consent_version", { length: 255 }),
    subscribedAt: timestamp("subscribed_at", { withTimezone: true }),
    unsubscribedAt: timestamp("unsubscribed_at", { withTimezone: true }),
    ...timestamps,
  },
  (table) => [
    uniqueIndex("idx_newsletter_subscribers_email_lower").on(sql`lower(${table.email})`),
    // Admin browse order (created_at desc, id desc); measured for #144, ADR-039.
    index("idx_newsletter_created_id").on(table.createdAt, table.id),
    // The status filter on /admin/newsletter shares the browse suffix.
    index("idx_newsletter_status_created_id").on(table.status, table.createdAt, table.id),
    check(
      "newsletter_subscribers_status_check",
      sql`${table.status} in ('subscribed', 'unsubscribed')`,
    ),
  ],
);

// Shared DB-backed fixed-window limiter (ISS-127 AC-12). Deliberately a table
// rather than an in-process Map: Vercel runs several instances, so a per-process
// counter lets a client fan a flood across them. The unique (key, window_start)
// pair makes the increment a single atomic upsert, which is what lets two
// instances agree on a count without a lock.
//
// `key` is a coarse fingerprint (`ip:…` / `email:…` / `newsletter:…`). It is an
// operational counter, never joined back to a person, and `expires_at` lets a
// cleanup job prune whole windows.
export const rateLimitBuckets = pgTable(
  "rate_limit_buckets",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    key: varchar("key", { length: 255 }).notNull(),
    windowStart: timestamp("window_start", { withTimezone: true }).notNull(),
    count: integer("count").notNull().default(0),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  },
  (table) => [
    uniqueIndex("idx_rate_limit_buckets_key_window").on(table.key, table.windowStart),
    index("idx_rate_limit_buckets_expires").on(table.expiresAt),
  ],
);

// ---------------------------------------------------------------------------
// 13. Data-subject rights (ISS-163 / ADR-043)
// ---------------------------------------------------------------------------
// ARCO requests are the durable record of a data-subject request, not a copy of
// the email that carried it. `subject_email` is the address the requester used
// for the request; `user_id` is set only when the request came from an
// authenticated account. The inbox is staff-operated (`privacy:manage`) and
// every transition writes an `admin_audit_log` row.
export const privacyRequests = pgTable(
  "privacy_requests",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
    type: varchar("type", { length: 20 }).notNull(),
    status: varchar("status", { length: 30 }).notNull().default("received"),
    channel: varchar("channel", { length: 20 }).notNull().default("account"),
    subjectEmail: varchar("subject_email", { length: 255 }).notNull(),
    details: text("details"),
    // LFPDPPP: 20 business days to respond, then 15 business days to execute.
    // Both are computed at creation and may be extended by an audited action.
    responseDueAt: timestamp("response_due_at", { withTimezone: true }).notNull(),
    executionDueAt: timestamp("execution_due_at", { withTimezone: true }),
    respondedAt: timestamp("responded_at", { withTimezone: true }),
    responseSummary: text("response_summary"),
    handledByUserId: uuid("handled_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    closedAt: timestamp("closed_at", { withTimezone: true }),
    // Rectification audit link (ISS-163). The request row is retained for 5
    // years; the admin audit log is only kept for 2. Store the corrected target
    // and the field keys here — never the email, name, or address values.
    rectificationTargetType: varchar("rectification_target_type", { length: 20 }),
    rectificationTargetId: uuid("rectification_target_id"),
    rectificationFields: jsonb("rectification_fields").$type<string[]>(),
    rectifiedAt: timestamp("rectified_at", { withTimezone: true }),
    ...timestamps,
  },
  (table) => [
    check(
      "privacy_requests_type_check",
      sql`${table.type} in ('access', 'rectification', 'cancellation', 'opposition')`,
    ),
    check(
      "privacy_requests_status_check",
      sql`${table.status} in ('received', 'in_review', 'awaiting_subject', 'resolved', 'rejected', 'cancelled')`,
    ),
    check("privacy_requests_channel_check", sql`${table.channel} in ('account', 'email', 'admin')`),
    check(
      "privacy_requests_rectification_target_check",
      sql`${table.rectificationTargetType} in ('order', 'booking') or ${table.rectificationTargetType} is null`,
    ),
    // Inbox work list: active statuses by due date, plus the browse suffix.
    index("idx_privacy_requests_status_due").on(table.status, table.responseDueAt),
    index("idx_privacy_requests_user_created").on(table.userId, table.createdAt),
    index("idx_privacy_requests_created_id").on(table.createdAt, table.id),
  ],
);

// Account deletion lifecycle (ISS-163 / ADR-043). Separate from privacy_requests
// because it has its own executor, cancellation, and commerce blockers. The
// service serializes active requests on the user row; a partial unique index is
// deliberately not used so cancelled/completed history remains queryable.
export const accountDeletionRequests = pgTable(
  "account_deletion_requests",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    status: varchar("status", { length: 20 }).notNull().default("scheduled"),
    requestedAt: timestamp("requested_at", { withTimezone: true }).notNull().defaultNow(),
    scheduledFor: timestamp("scheduled_for", { withTimezone: true }).notNull(),
    cancelledAt: timestamp("cancelled_at", { withTimezone: true }),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    blockedReason: text("blocked_reason"),
    handledByUserId: uuid("handled_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    ...timestamps,
  },
  (table) => [
    check(
      "account_deletion_requests_status_check",
      sql`${table.status} in ('scheduled', 'executing', 'completed', 'cancelled', 'blocked')`,
    ),
    index("idx_account_deletion_user_created").on(table.userId, table.createdAt),
    // Due-work sweep: scheduled rows by deadline.
    index("idx_account_deletion_status_scheduled").on(table.status, table.scheduledFor),
  ],
);

// A hold blocks retention/anonymization for one entity while a dispute, legal
// claim, or open request is being handled. Rows are released, never deleted.
export const privacyLegalHolds = pgTable(
  "privacy_legal_holds",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    entityType: varchar("entity_type", { length: 50 }).notNull(),
    entityId: varchar("entity_id", { length: 255 }).notNull(),
    reason: text("reason").notNull(),
    placedByUserId: uuid("placed_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    releasedAt: timestamp("released_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("idx_privacy_legal_holds_entity").on(table.entityType, table.entityId),
    index("idx_privacy_legal_holds_active").on(table.releasedAt),
  ],
);

// Single-use email verification/change tokens (ISS-163 / ADR-043). Only a
// SHA-256 hash is stored; the raw token exists in the email link and is never
// logged. A new token for the same user+purpose consumes the previous one.
export const emailVerificationTokens = pgTable(
  "email_verification_tokens",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    email: varchar("email", { length: 255 }).notNull(),
    tokenHash: varchar("token_hash", { length: 64 }).notNull().unique(),
    purpose: varchar("purpose", { length: 20 }).notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    consumedAt: timestamp("consumed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    check(
      "email_verification_tokens_purpose_check",
      sql`${table.purpose} in ('verify', 'change_email')`,
    ),
    index("idx_email_verification_tokens_user").on(table.userId, table.purpose),
    index("idx_email_verification_tokens_expires").on(table.expiresAt),
  ],
);
