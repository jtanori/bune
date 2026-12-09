#!/usr/bin/env npx tsx
/**
 * Storefront catalog benchmark — ISS-190 / #176 (SR-AC-08, SR-AC-11).
 *
 * Produces the evidence that decides two questions:
 *   1. Does the new browse query stay inside the 250 ms budget at 10,000
 *      products, on page 1 and on the deepest real page?
 *   2. Does any candidate index earn its keep? (No index is added here unless a
 *      plan shows it is needed.)
 *
 * This is deliberately NOT part of the test suite: it needs a disposable
 * PostgreSQL database and 10,000 synthetic products.
 *
 * Safety:
 *   - refuses NODE_ENV=production;
 *   - refuses a non-local host;
 *   - refuses unless the database name contains "catalog_bench";
 *   - --seed replaces only prefixed `bench-` catalog rows in that database.
 *
 * Typical run:
 *   create db commerce_catalog_bench, then
 *   DATABASE_URL_UNPOOLED=postgres://.../commerce_catalog_bench npm run db:migrate
 *   (bind every migration alias the migrator reads — see scripts/bench/README.md)
 *   BENCH_DATABASE_URL=postgres://.../commerce_catalog_bench \
 *     npx tsx scripts/bench/storefront-catalog.ts --seed --count --plans
 *
 * The queries mirror `src/modules/catalog/browse.ts`. They are written out in
 * SQL rather than imported so this script can measure a plan without booting
 * the app's module graph, and so the row projection matches what the route
 * renders. `--count` uses the real module through a `debug` client instead.
 *
 * See scripts/bench/README.md.
 */
import postgres from "postgres";
import { searchPattern } from "../../src/lib/pagination";

const PAGE_SIZE = 24;
const DEFAULT_SCALE = 10_000;
const MAX_SCALE = 100_000;
const BUDGET_MS = 250;
const PREFIX = "bench-";

interface Args {
  seed: boolean;
  count: boolean;
  plans: boolean;
  cleanup: boolean;
  indexes: boolean;
  dropIndexes: boolean;
  json: boolean;
  scale: number;
}

function fail(message: string): never {
  console.error(`[bench] ${message}`);
  process.exit(1);
}

function has(argv: string[], name: string): boolean {
  return argv.some((arg) => arg === `--${name}`);
}

function value(argv: string[], name: string): string | undefined {
  const arg = argv.find(
    (candidate) => candidate === `--${name}` || candidate.startsWith(`--${name}=`),
  );
  if (!arg) return undefined;
  const equals = arg.indexOf("=");
  return equals < 0 ? "" : arg.slice(equals + 1);
}

function parseArgs(argv: string[]): Args {
  const scale = Number(value(argv, "scale") ?? DEFAULT_SCALE);
  if (!Number.isSafeInteger(scale) || scale < 100 || scale > MAX_SCALE) {
    fail(`--scale must be an integer between 100 and ${MAX_SCALE.toLocaleString()}`);
  }
  return {
    seed: has(argv, "seed"),
    count: has(argv, "count"),
    plans: has(argv, "plans"),
    cleanup: has(argv, "cleanup"),
    indexes: has(argv, "indexes"),
    dropIndexes: has(argv, "drop-indexes"),
    json: has(argv, "json"),
    scale,
  };
}

function usage(): void {
  console.log(`Storefront catalog benchmark (ISS-190 / #176)

Usage:
  BENCH_DATABASE_URL=postgres://.../commerce_catalog_bench \\
    npx tsx scripts/bench/storefront-catalog.ts --seed --count --plans [--json]

Flags:
  --seed          replace the prefixed bench catalog rows and generate products
  --count         run the real browse module and print statement counts
  --plans         EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) the measured pages
  --cleanup       delete the prefixed bench rows
  --indexes       create the candidate indexes
  --drop-indexes  drop those candidate indexes
  --scale=N       product count (default ${DEFAULT_SCALE.toLocaleString()}, max ${MAX_SCALE.toLocaleString()})
  --json          emit one compact JSON object

Safety: local host only; the database name must contain "catalog_bench".
`);
}

/**
 * The seed, one statement per entry.
 *
 * Sent as separate `unsafe()` calls on purpose: postgres.js silently
 * executes nothing when the *last* segment of a multi-statement string
 * begins with a `--` line comment, and the failure mode looks exactly
 * like a successful seed that produced zero rows. One statement per call
 * cannot hit that path, and a mid-script error names its own statement.
 *
 * Placeholders: ${PREFIX}, ${CATEGORIES} (category count), ${SCALE}.
 */
function isLocalHost(hostname: string): boolean {
  return ["localhost", "127.0.0.1", "[::1]"].includes(hostname);
}

/**
 * The display-variant lateral, mirroring `src/modules/catalog/browse.ts`.
 * `left join lateral ... on true` with `limit 1` is what Drizzle emits.
 */
const DISPLAY_VARIANT = `
  left join lateral (
    select v.price_in_cents,
           v.compare_at_price_in_cents,
           v.currency,
           coalesce(i.available_stock, 0) as available_stock
    from product_variants v
    left join inventory_levels i on i.variant_id = v.id
    where v.product_id = p.id
    order by v.is_active desc, v.created_at asc, v.id asc
    limit 1
  ) dv on true`;

/**
 * The shape `loadCatalogPage` ships: page ids first, display variant second, in
 * one statement. The single-stage variant below is kept as a measured
 * comparison, not as the shipped query.
 */
const PAGE_SQL = `
  with page_ids as (
    select p.id
    from products p
    where p.is_archived = false
    order by p.created_at desc, p.id desc
    limit ${PAGE_SIZE} offset $1
  )
  select p.id, p.slug, p.title, p.product_type, c.slug as category_slug,
         dv.price_in_cents, dv.currency, dv.available_stock
  from page_ids
  join products p on p.id = page_ids.id
  left join categories c on c.id = p.category_id
  ${DISPLAY_VARIANT}
  order by p.created_at desc, p.id desc`;

/** Pre-fix shape, kept for the before/after evidence attached to #176. */
const PAGE_SQL_SINGLE_STAGE = `
  select p.id, p.slug, p.title, p.product_type, c.slug as category_slug,
         dv.price_in_cents, dv.currency, dv.available_stock
  from products p
  left join categories c on c.id = p.category_id
  ${DISPLAY_VARIANT}
  where p.is_archived = false
  order by p.created_at desc, p.id desc
  limit ${PAGE_SIZE} offset $1`;

/**
 * Every filter/sort the storefront supports, shaped exactly like
 * `loadCatalogPage`: page ids (with the display variant joined *into* stage 1
 * only when the predicate or the sort key needs it), then the projection
 * joined back and ordered by the same key.
 *
 * The projection carries the same columns `browse.ts` selects — description,
 * currency, compare-at price and stock included — because a narrower select
 * reads a plan the route never runs.
 *
 * `$1` is the offset; `$2` is the filter value where one exists.
 */
function shippedPageSql(sort: "featured" | "price-asc", options: { inStock?: boolean } = {}) {
  const priceSort = sort === "price-asc";
  // `inStock` and `price-*` need the display variant inside stage 1.
  const stageOneX = priceSort || options.inStock;
  const stageOneLateral = stageOneX
    ? `
    left join categories c on c.id = p.category_id
    ${DISPLAY_VARIANT}`
    : `
    left join categories c on c.id = p.category_id`;
  const stageOneFilter = options.inStock ? "and coalesce(dv.available_stock, 0) > 0" : "";
  const stageOneOrder = priceSort
    ? "order by dv.price_in_cents asc nulls last, p.id asc"
    : "order by p.created_at desc, p.id desc";
  const projectOrder = priceSort
    ? "order by dv.price_in_cents asc nulls last, p.id asc"
    : "order by p.created_at desc, p.id desc";

  return `
  with page_ids as (
    select p.id
    from products p${stageOneLateral}
    where p.is_archived = false ${stageOneFilter}
    ${stageOneOrder}
    limit ${PAGE_SIZE} offset $1
  )
  select p.id, p.slug, p.title, p.description, p.product_type, c.slug as category_slug,
         dv.price_in_cents, dv.compare_at_price_in_cents, dv.currency, dv.available_stock
  from page_ids
  join products p on p.id = page_ids.id
  left join categories c on c.id = p.category_id
  ${DISPLAY_VARIANT}
  ${projectOrder}`;
}

const PRICE_SQL = shippedPageSql("price-asc");
// Category and search add a predicate to stage 1; both keep the shipped shape.
const CATEGORY_SQL = shippedPageSql("featured").replace(
  "where p.is_archived = false",
  "where p.is_archived = false and c.slug = $2",
);
const SEARCH_SQL = shippedPageSql("featured").replace(
  "where p.is_archived = false",
  "where p.is_archived = false and (p.title ilike $2 or p.description ilike $2)",
);
const INSTOCK_SQL = shippedPageSql("featured", { inStock: true });

async function assertSchema(sql: postgres.Sql): Promise<void> {
  for (const table of ["products", "product_variants", "inventory_levels", "categories"]) {
    const rows = (await sql.unsafe(
      `select to_regclass('public.${table}')::text as name`,
    )) as unknown as Array<{ name: string | null }>;
    if (!rows[0]?.name) {
      fail(`missing table public.${table}; create the database and run npm run db:migrate`);
    }
  }
}

async function cleanup(sql: postgres.Sql): Promise<void> {
  await sql.unsafe(`delete from products where slug like '${PREFIX}%'`);
  await sql.unsafe(`delete from categories where slug like '${PREFIX}%'`);
}

interface CandidateIndex {
  name: string;
  statement: string;
  why: string;
}

/**
 * The candidates named in the plan (§9). Each is measured, not assumed:
 * `--indexes --plans` is compared against `--drop-indexes --plans` on the same
 * database and the same scale.
 */
const CANDIDATES: CandidateIndex[] = [
  {
    name: "idx_bench_products_category_created_id",
    statement:
      "create index if not exists idx_bench_products_category_created_id on products (category_id, created_at, id)",
    why: "category-filtered browse pages",
  },
  {
    name: "idx_bench_products_browse_created_id",
    statement:
      "create index if not exists idx_bench_products_browse_created_id on products (created_at, id) where is_archived = false",
    why: "default newest-first browse (partial: archived rows never render)",
  },
  {
    name: "idx_bench_variants_display",
    statement:
      "create index if not exists idx_bench_variants_display on product_variants (product_id, is_active desc, created_at, id)",
    why: "the display-variant lateral",
  },
];

async function seed(sql: postgres.Sql, scale: number): Promise<void> {
  console.error(
    `[bench] seeding ${scale.toLocaleString()} products (this replaces ${PREFIX} rows)...`,
  );
  await cleanup(sql);
  const categories = Math.max(4, Math.min(20, Math.round(Math.sqrt(scale))));

  await sql.unsafe(`
    insert into categories (name, slug, sort_order)
    select 'Bench Category ' || g, '${PREFIX}cat-' || g, g
    from generate_series(1, ${categories}) g
    on conflict (slug) do nothing;
  `);

  await sql.unsafe(`
    insert into products (title, slug, description, product_type, category_id, is_archived, attributes, created_at, updated_at)
    select
      case when g % 7 = 0 then 'Bench Wool Hoodie ' || g else 'Bench Product ' || g end,
      '${PREFIX}product-' || g,
      case when g % 11 = 0
           then 'Crafted from merino wool, batch ' || g
           else 'Synthetic catalog row ' || g end,
      case when g % 5 = 0 then 'digital'
           when g % 13 = 0 then 'booking'
           else 'physical' end,
      (select id from categories where slug = '${PREFIX}cat-' || ((g % ${categories}) + 1)),
      (g % 20 = 0),
      jsonb_build_object('material', case when g % 3 = 0 then 'Merino Wool' else 'Cotton' end,
                         'batch', (g % 50)::text),
      now() - ((g % 730) || ' days')::interval - ((g % 86400) || ' seconds')::interval,
      now()
    from generate_series(1, ${scale}) g
    on conflict (slug) do nothing;
  `);

  // Two variants per product — one inactive, one active — so the display-variant
  // lateral has a real ordering decision to make. The product number is parsed
  // back out of the slug because the cross join hides the outer series alias.
  await sql.unsafe(`
    insert into product_variants (product_id, sku, name, price_in_cents, currency, is_active, created_at, updated_at)
    select p.id,
           '${PREFIX}sku-' || n || '-' || v,
           case when v = 1 then 'Retired' else 'Default' end,
           1000 + ((n * 37 + v * 11) % 20000),
           'USD',
           (v = 2),
           now() - ((n % 730) || ' days')::interval - ((v * 60) || ' seconds')::interval,
           now()
    from products p
    cross join generate_series(1, 2) v
    cross join lateral (select substring(p.slug from '${PREFIX}product-(\\d+)$')::int as n) parsed
    where p.slug like '${PREFIX}product-%'
      and parsed.n is not null
    on conflict (sku) do nothing;
  `);

  await sql.unsafe(`
    insert into inventory_levels (variant_id, total_stock, reserved_stock, available_stock, updated_at)
    select v.id,
           case when empty_stock then 0 else 25 end,
           case when empty_stock then 0 else 0 end,
           case when empty_stock then 0 else 25 end,
           now()
    from (
      select id, (row_number() over (order by id)) % 6 = 0 as empty_stock
      from product_variants
      where sku like '${PREFIX}sku-%-2'
    ) v
    on conflict (variant_id) do nothing;
  `);

  await sql.unsafe(
    "analyze products; analyze product_variants; analyze inventory_levels; analyze categories;",
  );

  const [productCount] = (await sql.unsafe(
    `select count(*)::int as count from products where slug like '${PREFIX}%'`,
  )) as unknown as Array<{ count: number }>;
  const [variantCount] = (await sql.unsafe(
    `select count(*)::int as variants from product_variants where sku like '${PREFIX}sku-%'`,
  )) as unknown as Array<{ variants: number }>;
  const count = productCount?.count ?? 0;
  const variants = variantCount?.variants ?? 0;
  // Reported, not assumed: a seed that silently inserts zero rows would make
  // every plan below measure an empty table and look fast.
  console.error(
    `[bench] seeded ${count.toLocaleString()} products, ${variants.toLocaleString()} variants`,
  );
  if (count !== scale) fail(`seed inserted ${count} products, expected ${scale}`);
  if (variants === 0)
    fail("seed inserted no variants; every plan below would measure an empty lateral");
}

interface ExplainRoot {
  Plan?: Record<string, unknown>;
  "Planning Time"?: number;
  "Execution Time"?: number;
}

interface Measurement {
  query: string;
  page: number;
  offset: number;
  executionMs: number;
  planningMs: number;
  rows: number;
  nodes: string[];
  indexes: string[];
}

function nodeTypes(node: unknown, out: string[] = []): string[] {
  if (!node || typeof node !== "object") return out;
  const record = node as Record<string, unknown>;
  if (typeof record["Node Type"] === "string") out.push(record["Node Type"]);
  const children = record.Plans;
  if (Array.isArray(children)) for (const child of children) nodeTypes(child, out);
  return out;
}

function indexNames(node: unknown, out: string[] = []): string[] {
  if (!node || typeof node !== "object") return out;
  const record = node as Record<string, unknown>;
  if (typeof record["Index Name"] === "string") out.push(record["Index Name"]);
  const children = record.Plans;
  if (Array.isArray(children)) for (const child of children) indexNames(child, out);
  return out;
}

interface Measurement {
  query: string;
  page: number;
  offset: number;
  executionMs: number;
  planningMs: number;
  rows: number;
  nodes: string[];
  indexes: string[];
}

async function explain(
  sql: postgres.Sql,
  name: string,
  page: number,
  statement: string,
  params: unknown[],
): Promise<Measurement> {
  const offset = (page - 1) * PAGE_SIZE;
  // Inlined via the safe parameter substitution postgres.js already does; the
  // EXPLAIN wrapper keeps the plan of the real statement.
  const rows = (await sql.unsafe(
    `explain (analyze, buffers, format json) ${statement}`,
    params as never,
  )) as unknown as Array<Record<string, unknown>>;
  const raw = rows[0]?.["QUERY PLAN"];
  const root = (Array.isArray(raw) ? raw[0] : raw) as ExplainRoot | undefined;
  const plan = root?.Plan;
  return {
    query: name,
    page,
    offset,
    executionMs: Number(root?.["Execution Time"] ?? 0),
    planningMs: Number(root?.["Planning Time"] ?? 0),
    rows: Number(plan?.["Actual Rows"] ?? 0),
    nodes: nodeTypes(plan),
    indexes: indexNames(plan),
  };
}

async function plans(sql: postgres.Sql, scale: number, asJson: boolean): Promise<Measurement[]> {
  // The deepest page that actually holds rows, computed from the *live* row
  // count (the seed archives one row in twenty, and any pre-existing rows in the
  // benchmark database count too). Measuring the first page past the end would
  // say nothing about deep offsets.
  const [visible] = (await sql.unsafe(
    "select count(*)::int as count from products where is_archived = false",
  )) as unknown as Array<{ count: number }>;
  const total = visible?.count ?? 0;
  const deepest = Math.max(1, Math.floor((total - 1) / PAGE_SIZE) + 1);
  const category = `${PREFIX}cat-3`;
  const cases: Array<[string, number, string, unknown[]]> = [
    ["page-1 default sort", 1, PAGE_SQL, [0]],
    [
      "deepest page single-stage (pre-fix)",
      deepest,
      PAGE_SQL_SINGLE_STAGE,
      [(deepest - 1) * PAGE_SIZE],
    ],
    ["deepest page default sort", deepest, PAGE_SQL, [(deepest - 1) * PAGE_SIZE]],
    ["page-1 price-asc", 1, PRICE_SQL, [0]],
    ["page-1 inStock=1", 1, INSTOCK_SQL, [0]],
    ["page-1 category filter", 1, CATEGORY_SQL, [0, category]],
    ["page-1 search", 1, SEARCH_SQL, [0, searchPattern("merino wool")]],
  ];
  const output: Measurement[] = [];
  for (const [name, page, statement, params] of cases) {
    const measurement = await explain(sql, name, page, statement, params);
    output.push(measurement);
    if (!asJson) {
      const verdict = measurement.executionMs <= BUDGET_MS ? "ok" : "OVER BUDGET";
      console.log(
        `${name.padEnd(28)} page ${String(page).padStart(4)} ` +
          `${measurement.executionMs.toFixed(1).padStart(8)} ms (plan ${measurement.planningMs.toFixed(1)} ms) ` +
          `rows ${String(measurement.rows).padStart(3)}  ${verdict}`,
      );
      console.log(
        `    nodes: ${measurement.nodes.slice(0, 6).join(" > ")}` +
          (measurement.indexes.length ? ` | indexes: ${measurement.indexes.join(", ")}` : ""),
      );
    }
  }
  return output;
}

/**
 * Statement counts through the shipped module, not a copy of its SQL. Values
 * are expected to match the production read path; the driver's one-time
 * `pg_catalog.pg_type` introspection is excluded (constant per connection).
 */
async function statementCounts(url: string): Promise<Record<string, number>> {
  const { drizzle } = await import("drizzle-orm/postgres-js");
  const schema = await import("../../src/infrastructure/db/schema");
  const { loadCatalogPage, loadFeaturedProducts } =
    await import("../../src/modules/catalog/browse");
  const { parseCatalogFilters } = await import("../../src/modules/catalog/browse-filters");

  const measured: Record<string, number> = {};
  const run = async (name: string, fn: (db: never) => Promise<unknown>) => {
    const statements: string[] = [];
    const client = postgres(url, {
      max: 2,
      prepare: false,
      onnotice: () => {},
      debug: (_connection, query) => {
        if (!/pg_catalog\.pg_type/.test(query)) statements.push(query);
      },
    });
    try {
      await fn(drizzle(client, { schema }) as never);
      measured[name] = statements.length;
    } finally {
      await client.end({ timeout: 5 });
    }
  };

  // The deepest populated page comes from the live visible count, exactly as
  // `--plans` computes it. Deriving it from DEFAULT_SCALE (10,000) would point
  // at page 417 while the seed archives one row in twenty, i.e. past the last
  // real page, where `loadCatalogPage` correctly skips the row query and the
  // measured statement count (2) would describe an empty page, not a full one.
  const probe = postgres(url, { max: 1, onnotice: () => {} });
  let deepest = 1;
  try {
    const [visible] = (await probe.unsafe(
      "select count(*)::int as count from products where is_archived = false",
    )) as unknown as Array<{ count: number }>;
    deepest = Math.max(1, Math.floor(((visible?.count ?? 1) - 1) / PAGE_SIZE) + 1);
  } finally {
    await probe.end({ timeout: 5 });
  }

  const filters = { ...parseCatalogFilters({}), pageSize: PAGE_SIZE };
  await run("catalog page 1", (db) => loadCatalogPage(filters, db as never));
  await run("catalog page 1 inStock", (db) =>
    loadCatalogPage({ ...filters, inStock: true }, db as never),
  );
  await run("catalog deepest page", (db) =>
    loadCatalogPage({ ...filters, page: deepest }, db as never),
  );
  await run("home featured strip", (db) => loadFeaturedProducts(8, db as never));
  return measured;
}

async function main(): Promise<void> {
  const argv = process.argv.slice(2);
  const args = parseArgs(argv);
  if (
    !args.seed &&
    !args.count &&
    !args.plans &&
    !args.cleanup &&
    !args.indexes &&
    !args.dropIndexes
  ) {
    usage();
    return;
  }

  if (process.env.NODE_ENV === "production") fail("refusing to benchmark with NODE_ENV=production");
  const url = process.env.BENCH_DATABASE_URL;
  if (!url) fail("set BENCH_DATABASE_URL to a dedicated local benchmark database");
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    fail("BENCH_DATABASE_URL is not a valid URL");
  }
  if (!isLocalHost(parsed.hostname)) fail("BENCH_DATABASE_URL must point at localhost/127.0.0.1");
  if (!/catalog_bench/i.test(parsed.pathname)) {
    fail('BENCH_DATABASE_URL database name must contain "catalog_bench"');
  }

  const sql = postgres(url, {
    max: 2,
    onnotice: () => {},
    debug: process.env.BENCH_DEBUG
      ? (_c, q) => console.error("[sql]", q.replace(/\s+/g, " ").slice(0, 160))
      : undefined,
  });
  const evidence: Record<string, unknown> = {
    generatedAt: new Date().toISOString(),
    scale: args.scale,
    pageSize: PAGE_SIZE,
    budgetMs: BUDGET_MS,
    postgresVersion: "",
  };
  try {
    await assertSchema(sql);
    const [versionRow] = (await sql.unsafe("select version()")) as unknown as Array<{
      version: string;
    }>;
    evidence.postgresVersion = (versionRow?.version ?? "unknown").split(",")[0];

    if (args.cleanup) await cleanup(sql);
    if (args.seed) await seed(sql, args.scale);
    if (args.indexes) {
      for (const candidate of CANDIDATES) {
        console.error(`[bench] create ${candidate.name} (${candidate.why})`);
        await sql.unsafe(candidate.statement);
      }
      await sql.unsafe("analyze products; analyze product_variants;");
    }
    if (args.dropIndexes) {
      for (const candidate of [...CANDIDATES].reverse()) {
        console.error(`[bench] drop ${candidate.name}`);
        await sql.unsafe(`drop index if exists ${candidate.name}`);
      }
      await sql.unsafe("analyze products; analyze product_variants;");
    }
    if (args.count) {
      const counts = await statementCounts(url);
      evidence.statements = counts;
      if (!args.json) {
        for (const [name, count] of Object.entries(counts)) {
          console.log(`${name.padEnd(24)} ${count} statement(s)`);
        }
      }
    }
    if (args.plans) {
      const results = await plans(sql, args.scale, args.json);
      evidence.plans = results;
      const maxExecutionMs = Math.max(...results.map((row) => row.executionMs));
      evidence.maxExecutionMs = maxExecutionMs;
      evidence.withinBudget = maxExecutionMs <= BUDGET_MS;
    }
    if (args.json) console.log(JSON.stringify(evidence, null, 2));
  } finally {
    await sql.end({ timeout: 2 });
  }
}

main().catch((error: unknown) => {
  console.error("[bench] failed", error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
