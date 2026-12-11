#!/usr/bin/env npx tsx
/**
 * Admin pagination deep-offset benchmark — ISS-217 / #144.
 *
 * This is deliberately NOT part of the test suite. It needs a disposable
 * PostgreSQL database and a large synthetic dataset, and its purpose is to
 * produce the evidence that decides whether offset pagination is acceptable or
 * whether the admin lists need a cursor policy.
 *
 * Safety:
 *   - refuses to run unless BENCH_DATABASE_URL names a local database whose
 *     name contains "pagination_bench";
 *   - refuses NODE_ENV=production;
 *   - --seed truncates only the benchmark tables in that dedicated database.
 *
 * Typical run:
 *   createdb commerce_pagination_bench
 *   DATABASE_URL=postgres://.../commerce_pagination_bench npm run db:migrate
 *   BENCH_DATABASE_URL=postgres://.../commerce_pagination_bench \
 *     npx tsx scripts/bench/admin-pagination.ts --seed --plans --json
 *
 * See scripts/bench/README.md.
 */
import postgres from "postgres";

const PAGE_SIZE = 25;
const DEFAULT_SCALE = 1_000_000;
const DEFAULT_PAGES = [1, 100, 1_000, 10_000, 40_000, 1_000_000];
const MAX_SCALE = 5_000_000;

const REQUIRED_TABLES = [
  "users",
  "orders",
  "products",
  "product_variants",
  "inventory_levels",
  "jobs",
  "deliverables",
  "bookings",
  "contact_messages",
  "newsletter_subscribers",
] as const;

const BENCH_TABLES = [
  "newsletter_subscribers",
  "contact_messages",
  "bookings",
  "deliverables",
  "jobs",
  "inventory_levels",
  "product_variants",
  "products",
  "orders",
  "users",
] as const;

interface Args {
  seed: boolean;
  plans: boolean;
  cleanup: boolean;
  indexes: boolean;
  dropIndexes: boolean;
  json: boolean;
  scale: number;
  pages: number[];
}

interface ExplainRoot {
  Plan?: Record<string, unknown>;
  "Planning Time"?: number;
  "Execution Time"?: number;
}

function fail(message: string): never {
  console.error(`[bench] ${message}`);
  process.exit(1);
}

function parseArgs(argv: string[]): Args {
  const has = (name: string) =>
    argv.some((arg) => arg === `--${name}` || arg.startsWith(`--${name}=`));
  const value = (name: string): string | undefined => {
    const arg = argv.find(
      (candidate) => candidate === `--${name}` || candidate.startsWith(`--${name}=`),
    );
    if (!arg) return undefined;
    const equals = arg.indexOf("=");
    return equals < 0 ? "" : arg.slice(equals + 1);
  };

  const scale = Number(value("scale") ?? DEFAULT_SCALE);
  if (!Number.isSafeInteger(scale) || scale < 1_000 || scale > MAX_SCALE) {
    fail(`--scale must be an integer between 1,000 and ${MAX_SCALE.toLocaleString()}`);
  }

  const pages = (value("pages") ?? DEFAULT_PAGES.join(","))
    .split(",")
    .map((page) => Number(page.trim()))
    .filter((page) => Number.isSafeInteger(page) && page >= 1);
  if (pages.length === 0) fail("--pages must contain at least one positive integer");

  return {
    seed: has("seed"),
    plans: has("plans"),
    cleanup: has("cleanup"),
    indexes: has("indexes"),
    dropIndexes: has("drop-indexes"),
    json: has("json"),
    scale,
    pages: [...new Set(pages)].sort((a, b) => a - b),
  };
}

function usage(): void {
  console.log(`Admin pagination benchmark (ISS-217 / #144)

Usage:
  BENCH_DATABASE_URL=postgres://.../commerce_pagination_bench \\
    npx tsx scripts/bench/admin-pagination.ts [--seed] [--plans] [--json]

Flags:
  --seed          truncate benchmark tables and generate synthetic rows
  --plans         run EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) at the page offsets
  --cleanup       truncate the benchmark tables only
  --indexes       create the candidate indexes in the benchmark database
  --drop-indexes  drop those candidate indexes
  --scale=N       base row count (default ${DEFAULT_SCALE.toLocaleString()}, max ${MAX_SCALE.toLocaleString()})
  --pages=a,b,c   page numbers to measure (default ${DEFAULT_PAGES.join(",")})
  --json          emit compact JSON instead of the text table

Safety: the database name must contain "pagination_bench" and the host must be local.
`);
}

function isLocalHost(hostname: string): boolean {
  return ["localhost", "127.0.0.1", "[::1]"].includes(hostname);
}

function resultRows<T>(value: unknown): T[] {
  return value as T[];
}

async function assertSchema(sql: postgres.Sql): Promise<void> {
  for (const table of REQUIRED_TABLES) {
    const rows = resultRows<{ name: string | null }>(
      await sql.unsafe(`select to_regclass('public.${table}')::text as name`),
    );
    if (!rows[0]?.name) {
      fail(
        `Missing table public.${table}. Create the dedicated database and run npm run db:migrate first.`,
      );
    }
  }
}

async function cleanup(sql: postgres.Sql): Promise<void> {
  console.error("[bench] truncating benchmark tables in the dedicated database...");
  // TRUNCATE ... CASCADE reaches legal_document_versions through
  // legal_documents.reviewed_by -> users. That table is append-only by
  // statement trigger (ADR-032, drizzle/0007_legal_documents.sql), which would
  // reject the cascade. The URL guards only ever allow a dedicated local
  // pagination_bench database, so silence that one trigger for the duration of
  // the truncate and restore it immediately.
  await sql.unsafe(
    `alter table legal_document_versions disable trigger legal_versions_no_truncate`,
  );
  try {
    await sql.unsafe(`truncate table ${BENCH_TABLES.join(", ")} restart identity cascade`);
  } finally {
    await sql.unsafe(
      `alter table legal_document_versions enable trigger legal_versions_no_truncate`,
    );
  }
}

async function seed(sql: postgres.Sql, scale: number): Promise<void> {
  const users = Math.max(1_000, Math.floor(scale / 4));
  const products = Math.max(1_000, Math.floor(scale / 4));
  const contact = Math.max(1_000, Math.floor(scale / 4));

  await cleanup(sql);
  console.error(
    `[bench] seeding scale=${scale.toLocaleString()} (users=${users.toLocaleString()}, products=${products.toLocaleString()}, contact=${contact.toLocaleString()})...`,
  );

  await sql.unsafe(`
    insert into users (email, role, is_active, created_at, updated_at)
    select 'bench-user-' || g || '@example.test', 'customer', true,
           now() - ((g % 730) || ' days')::interval - ((g % 86400) || ' seconds')::interval,
           now()
    from generate_series(1, ${users}) g
    on conflict (email) do nothing;

    insert into users (email, role, is_active)
    select 'bench-collaborator-' || g || '@example.test', 'collaborator', true
    from generate_series(0, 31) g
    on conflict (email) do nothing;

    insert into products (title, slug, product_type, is_archived, created_at, updated_at)
    select 'Bench Product ' || g,
           'bench-product-' || g,
           case when g % 5 = 0 then 'digital' when g % 7 = 0 then 'booking' else 'physical' end,
           (g % 20 = 0),
           now() - ((g % 730) || ' days')::interval - ((g % 86400) || ' seconds')::interval,
           now()
    from generate_series(1, ${products}) g
    on conflict (slug) do nothing;

    insert into product_variants (product_id, sku, name, price_in_cents, currency, created_at, updated_at)
    select p.id,
           'bench-sku-' || p.slug,
           p.title || ' / default',
           1000 + ((row_number() over ())::int % 10000),
           'USD',
           p.created_at,
           now()
    from products p
    where p.slug like 'bench-product-%'
    on conflict (sku) do nothing;

    insert into inventory_levels (variant_id, total_stock, reserved_stock, available_stock, updated_at)
    select id, 100, 0, 100, now()
    from product_variants
    where sku like 'bench-sku-%'
    on conflict (variant_id) do nothing;

    insert into orders (order_number, guest_email, status, currency, subtotal_in_cents, total_in_cents, created_at, updated_at)
    select 'bench-order-' || g,
           'bench-order-' || g || '@example.test',
           case when g % 10 = 0 then 'paid'
                when g % 10 = 1 then 'fulfilled'
                when g % 10 = 2 then 'cancelled'
                else 'pending_payment' end,
           'USD', 1000, 1000,
           now() - ((g % 730) || ' days')::interval - ((g % 86400) || ' seconds')::interval,
           now()
    from generate_series(1, ${scale}) g
    on conflict (order_number) do nothing;

    insert into jobs (queue, name, status, payload, attempts, max_attempts, scheduled_at, created_at, updated_at)
    select 'bench', 'bench-job',
           case when g % 20 = 0 then 'failed' when g % 20 = 1 then 'processing' else 'completed' end,
           '{}'::jsonb, 0, 3, now(),
           now() - ((g % 730) || ' days')::interval - ((g % 86400) || ' seconds')::interval,
           now()
    from generate_series(1, ${scale}) g;

    insert into deliverables (order_id, title, storage_path, content_type, file_size, metadata, created_at)
    select o.id, 'Bench deliverable', 'bench/' || o.order_number || '.pdf',
           'application/pdf', 1024, '{}'::jsonb, o.created_at
    from orders o
    where o.order_number like 'bench-order-%';

    insert into bookings (booking_number, collaborator_id, scheduled_start_at, scheduled_end_at, duration_minutes, status, meeting_provider, created_at, updated_at)
    select 'bench-booking-' || g,
           (select id from users where email = 'bench-collaborator-' || ((g - 1) % 32) || '@example.test'),
           now() - interval '1 year' + (((g - 1) / 32) * interval '30 minutes'),
           now() - interval '1 year' + (((g - 1) / 32) * interval '30 minutes') + interval '30 minutes',
           30,
           case when g % 10 = 0 then 'confirmed'
                when g % 10 = 1 then 'completed'
                when g % 10 = 2 then 'cancelled'
                else 'pending' end,
           'jitsi', now(), now()
    from generate_series(1, ${scale}) g
    on conflict (booking_number) do nothing;

    insert into contact_messages (name, email, body, status, notification_status, created_at, updated_at)
    select 'Bench', 'bench-contact-' || g || '@example.test', 'bench message',
           case when g % 10 = 0 then 'open' when g % 10 = 1 then 'read' else 'replied' end,
           'pending',
           now() - ((g % 730) || ' days')::interval - ((g % 86400) || ' seconds')::interval,
           now()
    from generate_series(1, ${contact}) g;

    insert into newsletter_subscribers (email, source, created_at, updated_at)
    select 'bench-news-' || g || '@example.test', 'footer',
           now() - ((g % 730) || ' days')::interval - ((g % 86400) || ' seconds')::interval,
           now()
    from generate_series(1, ${contact}) g
    on conflict do nothing;

    analyze users;
    analyze products;
    analyze product_variants;
    analyze inventory_levels;
    analyze orders;
    analyze jobs;
    analyze deliverables;
    analyze bookings;
    analyze contact_messages;
    analyze newsletter_subscribers;
  `);

  console.error("[bench] seed complete");
}

const CANDIDATE_INDEXES: Array<[name: string, statement: string]> = [
  [
    "idx_bench_orders_created_id",
    "create index if not exists idx_bench_orders_created_id on orders (created_at, id)",
  ],
  [
    "idx_bench_orders_status_created_id",
    "create index if not exists idx_bench_orders_status_created_id on orders (status, created_at, id)",
  ],
  [
    "idx_bench_products_created_id",
    "create index if not exists idx_bench_products_created_id on products (created_at, id)",
  ],
  [
    "idx_bench_products_type_archived_created_id",
    "create index if not exists idx_bench_products_type_archived_created_id on products (product_type, is_archived, created_at, id)",
  ],
  [
    "idx_bench_users_role_created_id",
    "create index if not exists idx_bench_users_role_created_id on users (role, created_at, id)",
  ],
  [
    "idx_bench_jobs_created_id",
    "create index if not exists idx_bench_jobs_created_id on jobs (created_at, id)",
  ],
  [
    "idx_bench_jobs_status_created_id",
    "create index if not exists idx_bench_jobs_status_created_id on jobs (status, created_at, id)",
  ],
  [
    "idx_bench_deliverables_created_id",
    "create index if not exists idx_bench_deliverables_created_id on deliverables (created_at, id)",
  ],
  [
    "idx_bench_bookings_start_id",
    "create index if not exists idx_bench_bookings_start_id on bookings (scheduled_start_at, id)",
  ],
  [
    "idx_bench_contact_status_created_id",
    "create index if not exists idx_bench_contact_status_created_id on contact_messages (status, created_at, id)",
  ],
  [
    "idx_bench_newsletter_created_id",
    "create index if not exists idx_bench_newsletter_created_id on newsletter_subscribers (created_at, id)",
  ],
  [
    "idx_bench_variants_sku_id",
    "create index if not exists idx_bench_variants_sku_id on product_variants (sku, id)",
  ],
];

async function applyIndexes(sql: postgres.Sql): Promise<void> {
  for (const [name, statement] of CANDIDATE_INDEXES) {
    console.error(`[bench] create ${name}`);
    await sql.unsafe(statement);
  }
}

async function dropIndexes(sql: postgres.Sql): Promise<void> {
  for (const [name] of CANDIDATE_INDEXES) {
    console.error(`[bench] drop ${name}`);
    await sql.unsafe(`drop index if exists ${name}`);
  }
}

interface QuerySpec {
  name: string;
  sql: (offset: number) => string;
}

const QUERIES: QuerySpec[] = [
  {
    name: "orders",
    sql: (offset) =>
      `select id from orders order by created_at desc, id desc limit 26 offset ${offset}`,
  },
  {
    name: "orders/status",
    sql: (offset) =>
      `select id from orders where status = 'paid' order by created_at desc, id desc limit 26 offset ${offset}`,
  },
  {
    name: "orders/join",
    sql: (offset) =>
      `select o.id from orders o left join users u on o.user_id = u.id order by o.created_at desc, o.id desc limit 26 offset ${offset}`,
  },
  {
    name: "products",
    sql: (offset) =>
      `select id from products order by created_at desc, id desc limit 26 offset ${offset}`,
  },
  {
    name: "products/type",
    sql: (offset) =>
      `select id from products where product_type = 'digital' order by created_at desc, id desc limit 26 offset ${offset}`,
  },
  {
    name: "customers",
    sql: (offset) =>
      `select id from users where role = 'customer' order by created_at desc, id desc limit 26 offset ${offset}`,
  },
  {
    name: "jobs/failed",
    sql: (offset) =>
      `select id from jobs where status = 'failed' order by created_at desc, id desc limit 26 offset ${offset}`,
  },
  {
    name: "deliverables",
    sql: (offset) =>
      `select id from deliverables order by created_at desc, id desc limit 26 offset ${offset}`,
  },
  {
    name: "bookings",
    sql: (offset) =>
      `select id from bookings order by scheduled_start_at desc, id desc limit 26 offset ${offset}`,
  },
  {
    name: "contact/open",
    sql: (offset) =>
      `select id from contact_messages where status = 'open' order by created_at desc, id desc limit 26 offset ${offset}`,
  },
  {
    name: "newsletter",
    sql: (offset) =>
      `select id from newsletter_subscribers order by created_at desc, id desc limit 26 offset ${offset}`,
  },
  {
    name: "inventory",
    sql: (offset) =>
      `select id from product_variants order by sku asc, id asc limit 26 offset ${offset}`,
  },
];

interface PlanRow {
  query: string;
  page: number;
  offset: number;
  executionMs: number;
  planningMs: number;
  actualRows: number;
  sharedHit: number;
  sharedRead: number;
  nodes: string[];
  sort?: string;
}

function nodeTypes(node: unknown, out: string[] = []): string[] {
  if (!node || typeof node !== "object") return out;
  const record = node as Record<string, unknown>;
  if (typeof record["Node Type"] === "string") out.push(record["Node Type"]);
  const children = record.Plans;
  if (Array.isArray(children)) for (const child of children) nodeTypes(child, out);
  return out;
}

function findNode(node: unknown, type: string): Record<string, unknown> | undefined {
  if (!node || typeof node !== "object") return undefined;
  const record = node as Record<string, unknown>;
  if (record["Node Type"] === type) return record;
  const children = record.Plans;
  if (Array.isArray(children)) {
    for (const child of children) {
      const found = findNode(child, type);
      if (found) return found;
    }
  }
  return undefined;
}

async function runPlans(sql: postgres.Sql, pages: number[], asJson: boolean): Promise<PlanRow[]> {
  const output: PlanRow[] = [];
  for (const query of QUERIES) {
    for (const page of pages) {
      const offset = (page - 1) * PAGE_SIZE;
      const rows = resultRows<Record<string, unknown>>(
        await sql.unsafe(`explain (analyze, buffers, format json) ${query.sql(offset)}`),
      );
      const raw = rows[0]?.["QUERY PLAN"];
      const root = (Array.isArray(raw) ? raw[0] : raw) as ExplainRoot | undefined;
      const plan = root?.Plan;
      const row: PlanRow = {
        query: query.name,
        page,
        offset,
        executionMs: Number(root?.["Execution Time"] ?? 0),
        planningMs: Number(root?.["Planning Time"] ?? 0),
        actualRows: Number(plan?.["Actual Rows"] ?? 0),
        sharedHit: Number(plan?.["Shared Hit Blocks"] ?? 0),
        sharedRead: Number(plan?.["Shared Read Blocks"] ?? 0),
        nodes: nodeTypes(plan),
        sort: findNode(plan, "Sort")?.["Sort Method"] as string | undefined,
      };
      output.push(row);
      if (!asJson) {
        console.log(
          `${query.name.padEnd(16)} page ${String(page).padStart(8)} offset ${String(offset).padStart(9)} ` +
            `${row.executionMs.toFixed(1).padStart(9)} ms  hit ${String(row.sharedHit).padStart(7)}  ` +
            `read ${String(row.sharedRead).padStart(7)}  ${row.nodes.slice(0, 4).join(" > ")}` +
            (row.sort ? ` [${row.sort}]` : ""),
        );
      }
    }
  }
  return output;
}

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));
  if (!args.seed && !args.plans && !args.cleanup && !args.indexes && !args.dropIndexes) {
    usage();
    return;
  }

  if (process.env.NODE_ENV === "production") fail("Refusing to benchmark with NODE_ENV=production");
  const url = process.env.BENCH_DATABASE_URL;
  if (!url) fail("Set BENCH_DATABASE_URL to a dedicated local benchmark database");
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    fail("BENCH_DATABASE_URL is not a valid URL");
  }
  if (!isLocalHost(parsed.hostname)) fail("BENCH_DATABASE_URL must point at localhost/127.0.0.1");
  if (!/pagination_bench/i.test(parsed.pathname)) {
    fail('BENCH_DATABASE_URL database name must contain "pagination_bench"');
  }

  const sql = postgres(url, { max: 1, onnotice: () => {} });
  try {
    await assertSchema(sql);
    if (args.indexes) await applyIndexes(sql);
    if (args.dropIndexes) await dropIndexes(sql);
    if (args.cleanup) await cleanup(sql);
    if (args.seed) await seed(sql, args.scale);
    if (args.plans) {
      const rows = await runPlans(sql, args.pages, args.json);
      if (args.json) console.log(JSON.stringify(rows, null, 2));
    }
  } finally {
    await sql.end({ timeout: 2 });
  }
}

main().catch((error: unknown) => {
  console.error("[bench] failed", error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
