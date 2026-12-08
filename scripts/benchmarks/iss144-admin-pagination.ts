import { execFileSync } from "node:child_process";
import { lstat, mkdir, realpath, writeFile } from "node:fs/promises";
import { basename, dirname, isAbsolute, relative, resolve, sep } from "node:path";
import postgres from "postgres";
import { and, asc, desc, eq, gte, ilike, lte, or, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import * as schema from "../../src/infrastructure/db/schema";
import {
  bookings,
  deliverables,
  jobs,
  orders,
  products,
  users,
} from "../../src/infrastructure/db/schema";

const PAGE_SIZE = 25;
const LOOKAHEAD = PAGE_SIZE + 1;
const API_DEFAULT_LIMIT = 50;
const API_MAX_LIMIT = 200;
const API_TESTED_SAFE_INTEGER_OFFSET = Number.MAX_SAFE_INTEGER;
const UI_MAX_ROUTE_OFFSET = 24_999_975;
const DEFAULT_ROWS = 1_000_000;
const DEFAULT_PGDATA = "/tmp/iss144-pg19/data";
const HOT_ORDERS_PERCENT = 10;
const BOOKING_ROWS = 100_000;
const MAX_ROWS = 1_500_000;
const MAX_RUNS = 5;
const HOT_CUSTOMER_ID = "40000000-0000-0000-0000-000000000001";
const HOT_CUSTOMER_EMAIL = "iss144-user-0001@example.invalid";
const COLLABORATOR_ID = "40000000-0000-0000-0000-000000000002";
const CATEGORY_ID = "90000000-0000-0000-0000-000000000001";
const DEFAULT_OUTPUT = "/tmp/iss144-admin-pagination-exploratory.json";
const DEFAULT_API_OUTPUT = "/tmp/iss144-admin-api-offset-exploratory.json";

interface SqlRenderable {
  toSQL(): { sql: string; params: unknown[] };
}

function createDatabase(client: ReturnType<typeof postgres>) {
  return drizzle(client, { schema });
}

type DrizzleDatabase = ReturnType<typeof createDatabase>;

interface QueryWindow {
  position: string;
  offset: number;
  page: number | null;
}

interface QuerySpec {
  name: string;
  description: string;
  countQuery: SqlRenderable;
  pageSize?: number;
  queryLimit?: number;
  windows?: (totalRows: number, pageSize: number) => QueryWindow[];
  buildQuery(offset: number, limit?: number): SqlRenderable;
}

type PlanNode = Record<string, unknown> & { Plans?: PlanNode[] };
type ExplainDocument = {
  Plan: PlanNode;
  "Planning Time": number;
  "Execution Time": number;
  Settings?: Record<string, string>;
};

type Measurement = {
  planningMs: number;
  executionMs: number;
  rootNode: string;
  rootActualRows: number | null;
  sharedHitBlocks: number;
  sharedReadBlocks: number;
  tempReadBlocks: number;
  tempWrittenBlocks: number;
  sortMethod: string | null;
  plan: ExplainDocument;
};

function positiveInteger(value: string | undefined, fallback: number, label: string): number {
  if (value === undefined) return fallback;
  if (!/^\d+$/.test(value)) throw new Error(`${label} must be a positive integer`);
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed < 1) throw new Error(`${label} must be a positive integer`);
  return parsed;
}

function benchmarkUrl(): string {
  const value = process.env.ISS144_BENCHMARK_URL;
  if (!value) {
    throw new Error(
      "Set ISS144_BENCHMARK_URL to the dedicated local benchmark database URL; DATABASE_URL is intentionally ignored.",
    );
  }

  const parsed = new URL(value);
  if (
    parsed.protocol !== "postgres:" &&
    parsed.protocol !== "postgresql:"
  ) {
    throw new Error("Benchmark URL must use PostgreSQL");
  }
  if (
    parsed.hostname !== "127.0.0.1" ||
    parsed.port !== "5543" ||
    parsed.pathname !== "/iss144_bench" ||
    parsed.username !== "commerce"
  ) {
    throw new Error(
      "Safety guard: benchmark must use commerce@127.0.0.1:5543/iss144_bench only",
    );
  }
  return value;
}

async function assertBenchmarkInstance(client: ReturnType<typeof postgres>) {
  const [identity] = await client<{
    database: string;
    version: string;
    data_directory: string;
    loopback: boolean;
    port: number;
  }[]>`
    SELECT current_database() AS database, version(),
      current_setting('data_directory') AS data_directory,
      inet_server_addr() = '127.0.0.1'::inet AS loopback,
      inet_server_port() AS port
  `;
  if (!identity) throw new Error("Could not verify benchmark PostgreSQL instance");

  const expectedDataDirectory = await realpath(
    resolve(process.env.ISS144_PGDATA ?? DEFAULT_PGDATA),
  );
  const actualDataDirectory = await realpath(identity.data_directory);
  if (
    identity.database !== "iss144_bench" ||
    !identity.version.includes("PostgreSQL 19.0") ||
    actualDataDirectory !== expectedDataDirectory ||
    !identity.loopback ||
    identity.port !== 5543
  ) {
    throw new Error(
      "Refusing benchmark: expected PostgreSQL 19.0, loopback port 5543, iss144_bench, and the owned PGDATA directory",
    );
  }
  return identity;
}

function isPathInside(root: string, candidate: string): boolean {
  const fromRoot = relative(root, candidate);
  return (
    fromRoot === "" ||
    (fromRoot !== ".." && !fromRoot.startsWith(`..${sep}`) && !isAbsolute(fromRoot))
  );
}

async function resolveFutureFilePath(filePath: string): Promise<string> {
  let ancestor = dirname(filePath);
  const remainingSegments = [basename(filePath)];

  while (true) {
    try {
      const realAncestor = await realpath(ancestor);
      return resolve(realAncestor, ...remainingSegments.reverse());
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
      const parent = dirname(ancestor);
      if (parent === ancestor) throw error;
      remainingSegments.push(basename(ancestor));
      ancestor = parent;
    }
  }
}

async function rejectSymbolicLink(filePath: string) {
  try {
    const entry = await lstat(filePath);
    if (entry.isSymbolicLink()) {
      throw new Error("Raw benchmark output must not target a symbolic link");
    }
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }
}

async function prepareOutputPath(requestedPath: string): Promise<string> {
  let worktreePath: string;
  try {
    worktreePath = execFileSync("git", ["rev-parse", "--show-toplevel"], {
      cwd: process.cwd(),
      encoding: "utf8",
    }).trim();
  } catch {
    throw new Error("Could not locate the Git worktree; run the benchmark from inside the repository");
  }
  worktreePath = await realpath(worktreePath);

  const requestedOutput = resolve(requestedPath);
  const assertOutsideWorktree = (candidate: string) => {
    if (isPathInside(worktreePath, candidate)) {
      throw new Error("Raw benchmark output must remain outside the Git worktree");
    }
  };
  assertOutsideWorktree(requestedOutput);
  await rejectSymbolicLink(requestedOutput);
  assertOutsideWorktree(await resolveFutureFilePath(requestedOutput));

  await mkdir(dirname(requestedOutput), { recursive: true });
  const realOutputDirectory = await realpath(dirname(requestedOutput));
  const safeOutput = resolve(realOutputDirectory, basename(requestedOutput));
  assertOutsideWorktree(safeOutput);
  await rejectSymbolicLink(safeOutput);
  return safeOutput;
}

function idExpression(prefix: string, numberExpression: string): string {
  return `('${prefix}-0000-0000-0000-' || lpad((${numberExpression})::text, 12, '0'))::uuid`;
}

const idPrefixes = {
  product: "10000000",
  variant: "20000000",
  order: "30000000",
  user: "40000000",
  job: "50000000",
  deliverable: "60000000",
  booking: "70000000",
  image: "80000000",
};

function userIdExpression(numberExpression: string): string {
  return idExpression(idPrefixes.user, numberExpression);
}

function orderUserIdExpression(numberExpression: string): string {
  return `CASE
    WHEN (${numberExpression}) % 10 = 0 THEN '${HOT_CUSTOMER_ID}'::uuid
    ELSE ${userIdExpression(`3 + (((${numberExpression}) - 1) % 998)`)}
  END`;
}

function createdAtExpression(numberExpression: string): string {
  // 8,760 deterministic two-hour buckets across two years, with many equal
  // created_at values per bucket so the route's id tie-breaker is exercised.
  return `(timestamptz '2024-01-01 00:00:00+00' + ((((${numberExpression}) * 97) % 8760)::int * interval '2 hours'))`;
}

async function compile(renderable: SqlRenderable) {
  return renderable.toSQL();
}

async function requireEmptyDatabase(client: ReturnType<typeof postgres>) {
  const tables = [
    "users",
    "categories",
    "products",
    "product_variants",
    "product_images",
    "inventory_levels",
    "orders",
    "jobs",
    "deliverables",
    "bookings",
  ];
  const occupied: string[] = [];
  for (const table of tables) {
    const rows = await client.unsafe(`SELECT count(*)::bigint AS count FROM public.${table}`);
    const row = rows[0] as unknown as { count: string | number } | undefined;
    if (!row) throw new Error(`Count query returned no row for ${table}`);
    const count = Number(row.count);
    if (count !== 0) occupied.push(`${table}=${count}`);
  }
  if (occupied.length) {
    throw new Error(
      `Refusing to seed: expected a fresh migrated database; found existing rows (${occupied.join(", ")})`,
    );
  }
}

async function seed(client: ReturnType<typeof postgres>, rows: number) {
  const identity = await assertBenchmarkInstance(client);
  await requireEmptyDatabase(client);
  console.log(
    `Seeding ${rows.toLocaleString()} synthetic rows per primary list table in ${identity.database} (${identity.version.split(",")[0]})`,
  );

  const productId = idExpression(idPrefixes.product, "g.n");
  const variantId = idExpression(idPrefixes.variant, "g.n");
  const orderId = idExpression(idPrefixes.order, "g.n");
  const jobId = idExpression(idPrefixes.job, "g.n");
  const deliverableId = idExpression(idPrefixes.deliverable, "g.n");
  const bookingId = idExpression(idPrefixes.booking, "g.n");
  const createdAt = createdAtExpression("g.n");

  const steps: Array<{ label: string; query: string; params?: unknown[] }> = [
    {
      label: "one category",
      query: `INSERT INTO categories (id, name, slug)
        VALUES ('${CATEGORY_ID}', 'ISS-144 synthetic category', 'iss144-synthetic-category')`,
    },
    {
      label: "1,000 users",
      query: `INSERT INTO users (id, email, role)
        SELECT ${userIdExpression("g.n")},
          'iss144-user-' || lpad(g.n::text, 4, '0') || '@example.invalid',
          CASE WHEN g.n = 2 THEN 'collaborator' ELSE 'customer' END
        FROM generate_series(1, 1000) AS g(n)`,
    },
    {
      label: "products",
      query: `INSERT INTO products (
          id, category_id, title, slug, description, product_type, is_archived,
          metadata, attributes, created_at, updated_at
        )
        SELECT ${productId}, '${CATEGORY_ID}',
          CASE WHEN g.n % 100 = 0 THEN 'ISS-144 searchable-needle product '
            ELSE 'ISS-144 synthetic product ' END || lpad(g.n::text, 8, '0'),
          CASE WHEN g.n % 100 = 0 THEN 'iss144-searchable-needle-product-'
            ELSE 'iss144-product-' END || lpad(g.n::text, 8, '0'),
          repeat('Synthetic listing description. ', 12),
          CASE g.n % 4 WHEN 0 THEN 'digital' WHEN 1 THEN 'physical'
            WHEN 2 THEN 'booking' ELSE 'service' END,
          (g.n % 20 = 0),
          '{"synthetic":true,"issue":"ISS-144"}'::jsonb,
          '{"material":"Synthetic","benchmark":"ISS-144"}'::jsonb,
          ${createdAt}, ${createdAt}
        FROM generate_series(1, $1::int) AS g(n)`,
      params: [rows],
    },
    {
      label: "one variant per product",
      query: `INSERT INTO product_variants (
          id, product_id, sku, name, price_in_cents, currency, options,
          is_active, created_at, updated_at
        )
        SELECT ${variantId}, ${idExpression(idPrefixes.product, "g.n")},
          'ISS144-SKU-' || lpad(g.n::text, 8, '0'), 'Synthetic variant',
          12500, 'USD', '{"size":"M"}'::jsonb, true,
          ${createdAt}, ${createdAt}
        FROM generate_series(1, $1::int) AS g(n)`,
      params: [rows],
    },
    {
      label: "one inventory row per variant",
      query: `INSERT INTO inventory_levels (variant_id, total_stock, reserved_stock, available_stock)
        SELECT ${variantId}, 100, 0, 100
        FROM generate_series(1, $1::int) AS g(n)`,
      params: [rows],
    },
    {
      label: "orders",
      query: `INSERT INTO orders (
          id, order_number, user_id, guest_email, status, currency,
          subtotal_in_cents, tax_in_cents, shipping_in_cents, total_in_cents,
          metadata, created_at, updated_at
        )
        SELECT ${orderId},
          CASE WHEN g.n % 100 = 0 THEN 'ISS144-NEEDLE-O-' ELSE 'ISS144-O-' END
            || lpad(g.n::text, 10, '0'),
          ${orderUserIdExpression("g.n")},
          CASE WHEN g.n % 100 = 0 THEN 'iss144-searchable-needle@example.invalid' ELSE NULL END,
          CASE g.n % 4 WHEN 0 THEN 'paid' WHEN 1 THEN 'fulfilled'
            WHEN 2 THEN 'pending_payment' ELSE 'cancelled' END,
          'USD', 12500, 0, 0, 12500,
          '{"synthetic":true,"issue":"ISS-144"}'::jsonb,
          ${createdAt}, ${createdAt}
        FROM generate_series(1, $1::int) AS g(n)`,
      params: [rows],
    },
    {
      label: "jobs",
      query: `INSERT INTO jobs (
          id, queue, name, status, payload, result, attempts, max_attempts,
          last_error, scheduled_at, created_at, updated_at
        )
        SELECT ${jobId},
          CASE WHEN g.n % 7 = 0 THEN 'deliverables'
            WHEN g.n % 2 = 0 THEN 'booking_reminders' ELSE 'email' END,
          CASE WHEN g.n % 7 = 0 THEN 'generate-deliverable' ELSE 'send-notification' END,
          CASE WHEN g.n % 20 = 0 THEN 'failed'
            WHEN g.n % 8 = 0 THEN 'completed' ELSE 'pending' END,
          '{"synthetic":true,"issue":"ISS-144"}'::jsonb,
          NULL,
          CASE WHEN g.n % 20 = 0 THEN 3 ELSE 0 END,
          3,
          CASE WHEN g.n % 20 = 0 THEN 'synthetic benchmark failure' ELSE NULL END,
          ${createdAt}, ${createdAt}, ${createdAt}
        FROM generate_series(1, $1::int) AS g(n)`,
      params: [rows],
    },
    {
      label: "deliverables",
      query: `INSERT INTO deliverables (
          id, order_id, user_id, title, storage_path, content_type, file_size,
          metadata, created_at
        )
        SELECT ${deliverableId}, ${idExpression(idPrefixes.order, "g.n")},
          ${orderUserIdExpression("g.n")},
          'ISS-144 synthetic deliverable ' || lpad(g.n::text, 8, '0'),
          'iss144-synthetic/' || lpad(g.n::text, 10, '0') || '.pdf',
          'application/pdf', 12288,
          '{"synthetic":true,"issue":"ISS-144","tokens":{"totalTokens":37}}'::jsonb,
          ${createdAt}
        FROM generate_series(1, $1::int) AS g(n)`,
      params: [rows],
    },
    {
      label: "100,000 bookings for the hot customer",
      query: `INSERT INTO bookings (
          id, booking_number, order_id, user_id, customer_email, customer_name,
          collaborator_id, scheduled_start_at, scheduled_end_at,
          duration_minutes, status, created_at, updated_at
        )
        SELECT ${bookingId}, 'ISS144-B-' || lpad(g.n::text, 10, '0'),
          ${idExpression(idPrefixes.order, "g.n * 10")},
          '${HOT_CUSTOMER_ID}', '${HOT_CUSTOMER_EMAIL}', 'Synthetic Benchmark Customer',
          '${COLLABORATOR_ID}', ${createdAtExpression("g.n")},
          ${createdAtExpression("g.n")} + interval '30 minutes',
          30, CASE WHEN g.n % 3 = 0 THEN 'completed' ELSE 'confirmed' END,
          ${createdAtExpression("g.n")}, ${createdAtExpression("g.n")}
        FROM generate_series(1, $1::int) AS g(n)`,
      params: [BOOKING_ROWS],
    },
  ];

  const start = Date.now();
  await client.begin(async (transaction) => {
    await transaction.unsafe("SET LOCAL statement_timeout = '20min'");
    for (const step of steps) {
      const stepStart = Date.now();
      await transaction.unsafe(step.query, (step.params ?? []) as never[]);
      console.log(`${step.label}: ${(Date.now() - stepStart) / 1000}s`);
    }
  });
  console.log(`Synthetic seed transaction committed in ${((Date.now() - start) / 1000).toFixed(1)}s`);

  for (const table of [
    "categories",
    "users",
    "products",
    "product_variants",
    "product_images",
    "inventory_levels",
    "orders",
    "jobs",
    "deliverables",
    "bookings",
  ]) {
    await client.unsafe(`ANALYZE public.${table}`);
  }

  const counts = await tableCounts(client);
  console.log("Seeded row counts:");
  for (const [table, count] of Object.entries(counts)) {
    console.log(`  ${table}: ${count.toLocaleString()}`);
  }
  console.log("ANALYZE completed for all seeded tables");
}

async function seedApiExtensions(client: ReturnType<typeof postgres>, rows: number) {
  await assertBenchmarkInstance(client);
  const counts = await tableCounts(client);
  const expectedBase: Record<string, number> = {
    categories: 1,
    users: 1000,
    products: rows,
    product_variants: rows,
    product_images: 0,
    inventory_levels: rows,
    orders: rows,
    jobs: rows,
    deliverables: rows,
    bookings: BOOKING_ROWS,
  };
  const mismatch = Object.entries(expectedBase).filter(([table, count]) => counts[table] !== count);
  if (mismatch.length) {
    throw new Error(
      `Refusing API extension: unexpected base counts (${mismatch
        .map(([table, count]) => `${table} expected ${count}, found ${counts[table]}`)
        .join("; ")})`,
    );
  }

  const [assignmentCount] = await client<{ count: string }[]>`
    SELECT count(*)::bigint AS count FROM orders WHERE assigned_to_user_id IS NOT NULL
  `;
  const [collaborator] = await client<{ id: string }[]>`
    SELECT id FROM users WHERE id = ${COLLABORATOR_ID}::uuid AND role = 'collaborator'
  `;
  if (Number(assignmentCount?.count ?? -1) !== 0 || !collaborator) {
    throw new Error("Refusing API extension: assignments already exist or collaborator is missing");
  }

  console.log(
    `Adding API-only synthetic relationships to the verified disposable DB: ${rows.toLocaleString()} images and about ${(rows / 10).toLocaleString()} assigned orders`,
  );
  const start = Date.now();
  await client.begin(async (transaction) => {
    await transaction.unsafe("SET LOCAL statement_timeout = '20min'");
    await transaction.unsafe(
      `INSERT INTO product_images (id, product_id, url, alt_text, sort_order, created_at)
       SELECT ${idExpression(idPrefixes.image, "g.n")},
         ${idExpression(idPrefixes.product, "g.n")},
         'https://example.invalid/iss144/products/' || lpad(g.n::text, 8, '0') || '.jpg',
         'Synthetic benchmark image', 0, ${createdAtExpression("g.n")}
       FROM generate_series(1, $1::int) AS g(n)`,
      [rows] as never[],
    );
    await transaction.unsafe(
      `UPDATE orders AS o SET assigned_to_user_id = $1::uuid
       FROM generate_series(10, $2::int, 10) AS g(n)
       WHERE o.id = ${idExpression(idPrefixes.order, "g.n")}`,
      [COLLABORATOR_ID, rows] as never[],
    );
  });

  await client.unsafe("ANALYZE public.product_images");
  await client.unsafe("ANALYZE public.orders");
  const finalCounts = await tableCounts(client);
  const [assigned] = await client<{ count: string | number }[]>`
    SELECT count(*)::bigint AS count FROM orders WHERE assigned_to_user_id = ${COLLABORATOR_ID}::uuid
  `;
  if (
    finalCounts.product_images !== rows ||
    Number(assigned?.count ?? -1) !== Math.floor(rows / 10)
  ) {
    throw new Error("API extension row-count verification failed");
  }
  console.log(`API-only synthetic relationships committed in ${((Date.now() - start) / 1000).toFixed(1)}s`);
  console.log(JSON.stringify({ product_images: finalCounts.product_images, collaborator_assigned_orders: assigned?.count }));
}

async function tableCounts(client: ReturnType<typeof postgres>): Promise<Record<string, number>> {
  const tables = [
    "categories",
    "users",
    "products",
    "product_variants",
    "product_images",
    "inventory_levels",
    "orders",
    "jobs",
    "deliverables",
    "bookings",
  ];
  const counts: Record<string, number> = {};
  for (const table of tables) {
    const rows = await client.unsafe(`SELECT count(*)::bigint AS count FROM public.${table}`);
    const row = rows[0] as unknown as { count: string | number } | undefined;
    if (!row) throw new Error(`Count query returned no row for ${table}`);
    counts[table] = Number(row.count);
  }
  return counts;
}

async function validateSeed(
  client: ReturnType<typeof postgres>,
  rows: number,
  apiExtended = false,
) {
  const counts = await tableCounts(client);
  const expected: Record<string, number> = {
    categories: 1,
    users: 1000,
    products: rows,
    product_variants: rows,
    product_images: apiExtended ? rows : 0,
    inventory_levels: rows,
    orders: rows,
    jobs: rows,
    deliverables: rows,
    bookings: BOOKING_ROWS,
  };
  const mismatch = Object.entries(expected).filter(([table, count]) => counts[table] !== count);
  if (mismatch.length) {
    throw new Error(
      `Unexpected seed counts: ${mismatch
        .map(([table, count]) => `${table} expected ${count}, found ${counts[table]}`)
        .join("; ")}`,
    );
  }
  const [assigned] = await client<{ count: string | number }[]>`
    SELECT count(*)::bigint AS count
    FROM orders
    WHERE assigned_to_user_id = ${COLLABORATOR_ID}::uuid
  `;
  const expectedAssigned = apiExtended ? Math.floor(rows / 10) : 0;
  if (Number(assigned?.count ?? -1) !== expectedAssigned) {
    throw new Error(
      `Unexpected collaborator-assigned order count: expected ${expectedAssigned}, found ${assigned?.count}`,
    );
  }
  return counts;
}

function compileCountQuery(spec: QuerySpec) {
  return spec.countQuery.toSQL();
}

function planDocument(value: unknown): ExplainDocument {
  const parsed = typeof value === "string" ? JSON.parse(value) : value;
  const first = Array.isArray(parsed) ? parsed[0] : parsed;
  if (!first || typeof first !== "object" || !("Plan" in first)) {
    throw new Error("PostgreSQL did not return an EXPLAIN JSON document");
  }
  return first as ExplainDocument;
}

function flattenPlan(root: PlanNode): PlanNode[] {
  return [root, ...(root.Plans ?? []).flatMap(flattenPlan)];
}

function sortDescription(node: PlanNode): string {
  if (node["Node Type"] === "Incremental Sort") {
    const groups = node["Full-sort Groups"] as Record<string, unknown> | undefined;
    const methods = groups?.["Sort Methods Used"];
    const method = Array.isArray(methods) ? methods.map(String).join("+") : "unknown";
    const groupCount = groups?.["Group Count"];
    return `incremental ${method}${typeof groupCount === "number" ? ` (${groupCount} groups)` : ""}`;
  }
  return String(node["Sort Method"] ?? "unknown");
}

function measurement(document: ExplainDocument): Measurement {
  const root = document.Plan;
  const nodes = flattenPlan(root);
  const sort = nodes.find(
    (node) => node["Node Type"] === "Sort" || node["Node Type"] === "Incremental Sort",
  );
  const number = (value: unknown) => (typeof value === "number" ? value : 0);
  return {
    planningMs: document["Planning Time"],
    executionMs: document["Execution Time"],
    rootNode: String(root["Node Type"] ?? "unknown"),
    rootActualRows: typeof root["Actual Rows"] === "number" ? root["Actual Rows"] : null,
    sharedHitBlocks: number(root["Shared Hit Blocks"]),
    sharedReadBlocks: number(root["Shared Read Blocks"]),
    tempReadBlocks: number(root["Temp Read Blocks"]),
    tempWrittenBlocks: number(root["Temp Written Blocks"]),
    sortMethod: sort ? sortDescription(sort) : null,
    plan: document,
  };
}

function median(values: number[]): number {
  if (!values.length) throw new Error("Cannot calculate median of an empty sample");
  const sorted = [...values].sort((left, right) => left - right);
  const middle = Math.floor(sorted.length / 2);
  if (sorted.length % 2) return sorted[middle] ?? 0;
  const lower = sorted[middle - 1];
  const upper = sorted[middle];
  if (lower === undefined || upper === undefined) throw new Error("Invalid median sample");
  return (lower + upper) / 2;
}

function pageWindows(totalRows: number, pageSize = PAGE_SIZE) {
  const lastPage = Math.max(1, Math.ceil(totalRows / pageSize));
  const entries = [
    { position: "first", page: 1 },
    { position: "page_100", page: 100 },
    { position: "page_1k", page: 1_000 },
    { position: "page_10k", page: 10_000 },
    { position: "page_40k", page: 40_000 },
    { position: "middle_50pct", page: Math.max(1, Math.ceil((totalRows * 0.5) / pageSize)) },
    { position: "deep_90pct", page: Math.max(1, Math.ceil((totalRows * 0.9) / pageSize)) },
    { position: "last", page: lastPage },
    { position: "beyond_last", page: lastPage + 1 },
    { position: "maximum_valid", page: 1_000_000 },
  ];
  const seen = new Set<number>();
  return entries.filter((entry) => {
    if (seen.has(entry.page)) return false;
    seen.add(entry.page);
    return true;
  });
}

function apiOffsetWindows(totalRows: number, pageSize: number): QueryWindow[] {
  const lastPage = Math.max(1, Math.ceil(totalRows / pageSize));
  const entries = [
    { position: "first", offset: 0 },
    { position: "page_100_offset", offset: 99 * pageSize },
    { position: "page_1k_offset", offset: 999 * pageSize },
    { position: "deep_90pct", offset: Math.floor((totalRows * 0.9) / pageSize) * pageSize },
    { position: "last", offset: Math.max(0, lastPage - 1) * pageSize },
    { position: "beyond_last", offset: lastPage * pageSize },
    { position: "ui_max_page_equivalent", offset: UI_MAX_ROUTE_OFFSET },
    { position: "max_safe_integer_offset", offset: API_TESTED_SAFE_INTEGER_OFFSET },
  ];
  const seen = new Set<number>();
  return entries
    .filter((entry) => {
      if (!Number.isSafeInteger(entry.offset) || entry.offset < 0) {
        throw new Error(`Invalid API offset window ${entry.position}: ${entry.offset}`);
      }
      if (seen.has(entry.offset)) return false;
      seen.add(entry.offset);
      return true;
    })
    .map((entry) => ({ ...entry, page: null }));
}

function productQuery(
  db: DrizzleDatabase,
  where: ReturnType<typeof and> | undefined,
  offset: number,
): SqlRenderable {
  return db.query.products.findMany({
    where,
    with: { variants: { with: { inventoryLevel: true } } },
    orderBy: [desc(products.createdAt), desc(products.id)],
    limit: LOOKAHEAD,
    offset,
  });
}

function querySpecs(db: DrizzleDatabase): QuerySpec[] {
  const productAllCount = db.select({ count: sql<number>`count(*)::int` }).from(products);
  const productDigitalCount = db
    .select({ count: sql<number>`count(*)::int` })
    .from(products)
    .where(and(eq(products.productType, "digital"), eq(products.isArchived, false)));
  const productSearchWhere = or(
    ilike(products.title, "%needle%"),
    ilike(products.slug, "%needle%"),
  );
  const productSearchCount = db
    .select({ count: sql<number>`count(*)::int` })
    .from(products)
    .where(productSearchWhere);
  const orderAllCount = db.select({ count: sql<number>`count(*)::int` }).from(orders);
  const orderPaidCount = db
    .select({ count: sql<number>`count(*)::int` })
    .from(orders)
    .where(eq(orders.status, "paid"));
  const orderSearchWhere = or(
    ilike(orders.orderNumber, "%needle%"),
    ilike(sql`coalesce(${users.email}, ${orders.guestEmail}, '')`, "%needle%"),
  );
  const orderSearchCount = db
    .select({ count: sql<number>`count(*)::int` })
    .from(orders)
    .leftJoin(users, eq(orders.userId, users.id))
    .where(orderSearchWhere);
  const jobAllCount = db.select({ count: sql<number>`count(*)::int` }).from(jobs);
  const jobFailedCount = db
    .select({ count: sql<number>`count(*)::int` })
    .from(jobs)
    .where(eq(jobs.status, "failed"));
  const failedDeliverablesJobCount = db
    .select({ count: sql<number>`count(*)::int` })
    .from(jobs)
    .where(and(eq(jobs.queue, "deliverables"), eq(jobs.status, "failed")));
  const deliverablesCount = db
    .select({ count: sql<number>`count(*)::int` })
    .from(deliverables)
    .leftJoin(orders, eq(deliverables.orderId, orders.id));
  const hotOrdersCount = db
    .select({ count: sql<number>`count(*)::int` })
    .from(orders)
    .where(eq(orders.userId, HOT_CUSTOMER_ID));
  const hotBookingsCount = db
    .select({ count: sql<number>`count(*)::int` })
    .from(bookings)
    .where(or(eq(bookings.userId, HOT_CUSTOMER_ID), eq(bookings.customerEmail, HOT_CUSTOMER_EMAIL)));
  const hotDeliverablesCount = db
    .select({ count: sql<number>`count(*)::int` })
    .from(deliverables)
    .where(eq(deliverables.userId, HOT_CUSTOMER_ID));
  const scopedSessionsWhere = and(
    eq(bookings.collaboratorId, COLLABORATOR_ID),
    eq(bookings.status, "confirmed"),
  );
  const scopedSessionsCount = db
    .select({ count: sql<number>`count(*)::int` })
    .from(bookings)
    .where(scopedSessionsWhere);

  return [
    {
      name: "products.all",
      description: "Admin products route, including variants and inventory relation projection",
      countQuery: productAllCount,
      buildQuery: (offset) => productQuery(db, undefined, offset),
    },
    {
      name: "products.digital_active",
      description: "Admin products route filtered by type=digital and archived=0",
      countQuery: productDigitalCount,
      buildQuery: (offset) =>
        productQuery(
          db,
          and(eq(products.productType, "digital"), eq(products.isArchived, false)),
          offset,
        ),
    },
    {
      name: "products.search_1pct",
      description: "Admin products route ILIKE title/slug search; deterministic 1% match rate",
      countQuery: productSearchCount,
      buildQuery: (offset) => productQuery(db, productSearchWhere, offset),
    },
    {
      name: "orders.all",
      description: "Admin orders route with its users left join",
      countQuery: orderAllCount,
      buildQuery: (offset) =>
        db
          .select({ order: orders, customerEmail: users.email })
          .from(orders)
          .leftJoin(users, eq(orders.userId, users.id))
          .orderBy(desc(orders.createdAt), desc(orders.id))
          .limit(LOOKAHEAD)
          .offset(offset),
    },
    {
      name: "orders.paid",
      description: "Admin orders route filtered by paid status",
      countQuery: orderPaidCount,
      buildQuery: (offset) =>
        db
          .select({ order: orders, customerEmail: users.email })
          .from(orders)
          .leftJoin(users, eq(orders.userId, users.id))
          .where(eq(orders.status, "paid"))
          .orderBy(desc(orders.createdAt), desc(orders.id))
          .limit(LOOKAHEAD)
          .offset(offset),
    },
    {
      name: "orders.search_1pct",
      description: "Admin orders route ILIKE order number/customer email search; deterministic 1% match rate",
      countQuery: orderSearchCount,
      buildQuery: (offset) =>
        db
          .select({ order: orders, customerEmail: users.email })
          .from(orders)
          .leftJoin(users, eq(orders.userId, users.id))
          .where(orderSearchWhere)
          .orderBy(desc(orders.createdAt), desc(orders.id))
          .limit(LOOKAHEAD)
          .offset(offset),
    },
    {
      name: "jobs.recent",
      description: "Admin jobs route: recent-jobs pager",
      countQuery: jobAllCount,
      buildQuery: (offset) =>
        db
          .select()
          .from(jobs)
          .orderBy(desc(jobs.createdAt), desc(jobs.id))
          .limit(LOOKAHEAD)
          .offset(offset),
    },
    {
      name: "jobs.failed",
      description: "Admin jobs route: independent failed-jobs pager",
      countQuery: jobFailedCount,
      buildQuery: (offset) =>
        db
          .select()
          .from(jobs)
          .where(eq(jobs.status, "failed"))
          .orderBy(desc(jobs.createdAt), desc(jobs.id))
          .limit(LOOKAHEAD)
          .offset(offset),
    },
    {
      name: "deliverables.generated",
      description: "Admin deliverables route: generated-files pager with orders left join",
      countQuery: deliverablesCount,
      buildQuery: (offset) =>
        db
          .select({ deliverable: deliverables, orderNumber: orders.orderNumber })
          .from(deliverables)
          .leftJoin(orders, eq(deliverables.orderId, orders.id))
          .orderBy(desc(deliverables.createdAt), desc(deliverables.id))
          .limit(LOOKAHEAD)
          .offset(offset),
    },
    {
      name: "deliverables.failed_jobs",
      description: "Admin deliverables route: independent failed-generation-jobs pager",
      countQuery: failedDeliverablesJobCount,
      buildQuery: (offset) =>
        db
          .select()
          .from(jobs)
          .where(and(eq(jobs.queue, "deliverables"), eq(jobs.status, "failed")))
          .orderBy(desc(jobs.createdAt), desc(jobs.id))
          .limit(LOOKAHEAD)
          .offset(offset),
    },
    {
      name: "sessions.collaborator_status",
      description: "Admin sessions route: collaborator plus status filters, left-joined email projection",
      countQuery: scopedSessionsCount,
      buildQuery: (offset) =>
        db
          .select({ booking: bookings, collaboratorEmail: users.email })
          .from(bookings)
          .leftJoin(users, eq(bookings.collaboratorId, users.id))
          .where(scopedSessionsWhere)
          .orderBy(desc(bookings.scheduledStartAt), asc(bookings.id))
          .limit(LOOKAHEAD)
          .offset(offset),
    },
    {
      name: "customer.orders",
      description: "Customer detail: independent order-history pager for the hot customer",
      countQuery: hotOrdersCount,
      buildQuery: (offset) =>
        db
          .select()
          .from(orders)
          .where(eq(orders.userId, HOT_CUSTOMER_ID))
          .orderBy(desc(orders.createdAt), desc(orders.id))
          .limit(LOOKAHEAD)
          .offset(offset),
    },
    {
      name: "customer.sessions",
      description: "Customer detail: independent session-history pager (user/email OR predicate)",
      countQuery: hotBookingsCount,
      buildQuery: (offset) =>
        db
          .select()
          .from(bookings)
          .where(or(eq(bookings.userId, HOT_CUSTOMER_ID), eq(bookings.customerEmail, HOT_CUSTOMER_EMAIL)))
          .orderBy(desc(bookings.scheduledStartAt), desc(bookings.id))
          .limit(LOOKAHEAD)
          .offset(offset),
    },
    {
      name: "customer.deliverables",
      description: "Customer detail: independent deliverables-history pager for the hot customer",
      countQuery: hotDeliverablesCount,
      buildQuery: (offset) =>
        db
          .select()
          .from(deliverables)
          .where(eq(deliverables.userId, HOT_CUSTOMER_ID))
          .orderBy(desc(deliverables.createdAt), desc(deliverables.id))
          .limit(LOOKAHEAD)
          .offset(offset),
    },
  ];
}

function apiProductsQuery(
  db: DrizzleDatabase,
  where: ReturnType<typeof and> | undefined,
  offset: number,
  limit: number,
): SqlRenderable {
  // Mirrors CatalogService.listProducts for the admin API. It intentionally has
  // no orderBy because the current service does not define a result order.
  return db.query.products.findMany({
    where,
    with: {
      category: true,
      variants: {
        where: (variant, { eq: equals }) => equals(variant.isActive, true),
        with: { inventoryLevel: true },
      },
      images: { orderBy: (image, { asc: ascending }) => [ascending(image.sortOrder)] },
    },
    limit,
    offset,
  });
}

function apiOrdersWhere(status?: string, search?: string) {
  const conditions = [];
  if (status) conditions.push(eq(orders.status, status));
  if (search) {
    const escaped = search.trim().replace(/[\\%_]/g, (character) => `\\${character}`);
    const pattern = `%${escaped}%`;
    conditions.push(or(ilike(orders.orderNumber, pattern), ilike(orders.guestEmail, pattern))!);
  }
  return and(...conditions);
}

function apiQuerySpecs(db: DrizzleDatabase): QuerySpec[] {
  const apiPage = {
    pageSize: API_MAX_LIMIT,
    queryLimit: API_MAX_LIMIT,
    windows: apiOffsetWindows,
  };

  const productActiveWhere = eq(products.isArchived, false);
  const productDigitalWhere = and(
    eq(products.isArchived, false),
    eq(products.productType, "digital"),
  );
  const productSearchWhere = or(
    ilike(products.title, "%needle%"),
    ilike(products.slug, "%needle%"),
  );
  const productActiveCount = db
    .select({ count: sql<number>`count(*)::int` })
    .from(products)
    .where(productActiveWhere);
  const productDigitalCount = db
    .select({ count: sql<number>`count(*)::int` })
    .from(products)
    .where(productDigitalWhere);
  const productSearchCount = db
    .select({ count: sql<number>`count(*)::int` })
    .from(products)
    .where(productSearchWhere);

  const allOrdersWhere = apiOrdersWhere();
  const paidOrdersWhere = apiOrdersWhere("paid");
  const searchedOrdersWhere = apiOrdersWhere(undefined, "needle");
  const allOrdersCount = db
    .select({ count: sql<number>`count(*)::int` })
    .from(orders)
    .where(allOrdersWhere);
  const paidOrdersCount = db
    .select({ count: sql<number>`count(*)::int` })
    .from(orders)
    .where(paidOrdersWhere);
  const searchedOrdersCount = db
    .select({ count: sql<number>`count(*)::int` })
    .from(orders)
    .where(searchedOrdersWhere);

  const allSessionsWhere = undefined;
  const scopedSessionsWhere = and(
    eq(bookings.collaboratorId, COLLABORATOR_ID),
    eq(bookings.status, "confirmed"),
  );
  const recentSessionsWhere = and(
    gte(bookings.scheduledStartAt, new Date("2025-10-01T00:00:00.000Z")),
    lte(bookings.scheduledEndAt, new Date("2026-01-01T00:00:00.000Z")),
  );
  const allSessionsCount = db
    .select({ count: sql<number>`count(*)::int` })
    .from(bookings);
  const scopedSessionsCount = db
    .select({ count: sql<number>`count(*)::int` })
    .from(bookings)
    .where(scopedSessionsWhere);
  const recentSessionsCount = db
    .select({ count: sql<number>`count(*)::int` })
    .from(bookings)
    .where(recentSessionsWhere);

  return [
    {
      name: "api.products.admin.default_active",
      description: "GET /api/v1/admin/products; includeArchived defaults false; API maximum limit=200; category + active variants/inventory + ordered images; no explicit orderBy",
      countQuery: productActiveCount,
      ...apiPage,
      buildQuery: (offset, limit = API_MAX_LIMIT) => apiProductsQuery(db, productActiveWhere, offset, limit),
    },
    {
      name: "api.products.admin.digital_active",
      description: "GET /api/v1/admin/products?productType=digital; default excludes archived; API maximum limit=200; no explicit orderBy",
      countQuery: productDigitalCount,
      ...apiPage,
      buildQuery: (offset, limit = API_MAX_LIMIT) => apiProductsQuery(db, productDigitalWhere, offset, limit),
    },
    {
      name: "api.products.admin.search_include_archived",
      description: "GET /api/v1/admin/products?search=needle&includeArchived=true; 1% match rate; API maximum limit=200; no explicit orderBy",
      countQuery: productSearchCount,
      ...apiPage,
      buildQuery: (offset, limit = API_MAX_LIMIT) => apiProductsQuery(db, productSearchWhere, offset, limit),
    },
    {
      name: "api.orders.admin.all",
      description: "GET /api/v1/admin/orders, staff branch; maximum limit=200; created_at DESC only (no id tie-breaker)",
      countQuery: allOrdersCount,
      ...apiPage,
      buildQuery: (offset, limit = API_MAX_LIMIT) =>
        db.select().from(orders).where(allOrdersWhere)
          .orderBy(desc(orders.createdAt)).limit(limit).offset(offset),
    },
    {
      name: "api.orders.admin.paid",
      description: "GET /api/v1/admin/orders?status=paid, staff branch; maximum limit=200; created_at DESC only",
      countQuery: paidOrdersCount,
      ...apiPage,
      buildQuery: (offset, limit = API_MAX_LIMIT) =>
        db.select().from(orders).where(paidOrdersWhere)
          .orderBy(desc(orders.createdAt)).limit(limit).offset(offset),
    },
    {
      name: "api.orders.admin.search_1pct",
      description: "GET /api/v1/admin/orders?search=needle, staff branch; order_number/guest_email ILIKE; maximum limit=200",
      countQuery: searchedOrdersCount,
      ...apiPage,
      buildQuery: (offset, limit = API_MAX_LIMIT) =>
        db.select().from(orders).where(searchedOrdersWhere)
          .orderBy(desc(orders.createdAt)).limit(limit).offset(offset),
    },
    {
      name: "api.sessions.admin.all",
      description: "GET /api/v1/admin/sessions, admin branch; maximum limit=200; scheduled_start_at DESC only (no id tie-breaker)",
      countQuery: allSessionsCount,
      ...apiPage,
      buildQuery: (offset, limit = API_MAX_LIMIT) =>
        db.select().from(bookings).where(allSessionsWhere)
          .orderBy(desc(bookings.scheduledStartAt)).limit(limit).offset(offset),
    },
    {
      name: "api.sessions.admin.collaborator_confirmed",
      description: "GET /api/v1/admin/sessions?collaboratorId=...&status=confirmed, admin branch; maximum limit=200",
      countQuery: scopedSessionsCount,
      ...apiPage,
      buildQuery: (offset, limit = API_MAX_LIMIT) =>
        db.select().from(bookings).where(scopedSessionsWhere)
          .orderBy(desc(bookings.scheduledStartAt)).limit(limit).offset(offset),
    },
    {
      name: "api.sessions.admin.date_range",
      description: "GET /api/v1/admin/sessions?from=2025-10-01&to=2026-01-01; scheduled_start_at/scheduled_end_at filters; maximum limit=200",
      countQuery: recentSessionsCount,
      ...apiPage,
      buildQuery: (offset, limit = API_MAX_LIMIT) =>
        db.select().from(bookings).where(recentSessionsWhere)
          .orderBy(desc(bookings.scheduledStartAt)).limit(limit).offset(offset),
    },
  ];
}

async function countRows(client: ReturnType<typeof postgres>, spec: QuerySpec): Promise<number> {
  const compiled = compileCountQuery(spec);
  const rows = await client.unsafe(compiled.sql, compiled.params as never[]);
  const row = rows[0] as unknown as { count: string | number } | undefined;
  if (!row) throw new Error(`Count query returned no row for ${spec.name}`);
  return Number(row.count);
}

async function explain(
  client: ReturnType<typeof postgres>,
  query: SqlRenderable,
): Promise<ExplainDocument> {
  const compiled = await compile(query);
  const explainQuery = `EXPLAIN (ANALYZE, BUFFERS, SETTINGS, FORMAT JSON) ${compiled.sql}`;
  const rows = await client.unsafe(explainQuery, compiled.params as never[]);
  const row = rows[0] as unknown as Record<string, unknown> | undefined;
  if (!row) throw new Error("EXPLAIN returned no row");
  return planDocument(row["QUERY PLAN"]);
}

async function measureCase(
  client: ReturnType<typeof postgres>,
  spec: QuerySpec,
  totalRows: number,
  runs: number,
) {
  const pageSize = spec.pageSize ?? PAGE_SIZE;
  const queryLimit = spec.queryLimit ?? LOOKAHEAD;
  const windows = spec.windows
    ? spec.windows(totalRows, pageSize)
    : pageWindows(totalRows, pageSize).map((window) => ({
        ...window,
        offset: (window.page - 1) * pageSize,
      }));
  const pages = [];
  for (const window of windows) {
    const offset = window.offset;
    const build = () => spec.buildQuery(offset, queryLimit);
    await explain(client, build()); // one warm-up; not included in the recorded samples
    const samples: Measurement[] = [];
    for (let run = 0; run < runs; run++) {
      samples.push(measurement(await explain(client, build())));
    }
    const medianTime = median(samples.map((sample) => sample.executionMs));
    const selected = samples.reduce((best, sample) =>
      Math.abs(sample.executionMs - medianTime) < Math.abs(best.executionMs - medianTime)
        ? sample
        : best,
    );
    pages.push({
      position: window.position,
      page: window.page,
      offset,
      sourceRows: totalRows,
      expectedReturnedRows: Math.max(0, Math.min(queryLimit, totalRows - offset)),
      queryLimit,
      medianExecutionMs: medianTime,
      medianPlanningMs: median(samples.map((sample) => sample.planningMs)),
      runs: samples,
      representativePlan: selected.plan,
    });
  }
  return {
    name: spec.name,
    description: spec.description,
    sourceRows: totalRows,
    requestedLimit: queryLimit,
    pageSize,
    pages,
  };
}

async function measureNonPagedQuery(
  client: ReturnType<typeof postgres>,
  name: string,
  description: string,
  query: SqlRenderable,
  runs: number,
) {
  await explain(client, query);
  const samples: Measurement[] = [];
  for (let run = 0; run < runs; run++) samples.push(measurement(await explain(client, query)));
  return {
    name,
    description,
    medianExecutionMs: median(samples.map((sample) => sample.executionMs)),
    medianPlanningMs: median(samples.map((sample) => sample.planningMs)),
    runs: samples,
  };
}

function findSortMethod(node: PlanNode): string | null {
  if (node["Node Type"] === "Sort" || node["Node Type"] === "Incremental Sort") {
    return sortDescription(node);
  }
  for (const child of node.Plans ?? []) {
    const method = findSortMethod(child);
    if (method) return method;
  }
  return null;
}

function summaryRows(report: {
  queries: Array<{
    name: string;
    pages: Array<{
      position: string;
      page: number | null;
      offset: number;
      expectedReturnedRows: number;
      medianExecutionMs: number;
      representativePlan: ExplainDocument;
    }>;
  }>;
  nonPagedQueries: Array<{ name: string; medianExecutionMs: number; runs: Measurement[] }>;
}) {
  const rows: string[] = [
    "| Query | Window | Page | Offset | Expected rows | Median ms | Shared hit/read | Temp read/write | Root node | Sort method |",
    "|---|---:|---:|---:|---:|---:|---:|---:|---|---|",
  ];
  for (const query of report.queries) {
    for (const page of query.pages) {
      const root = page.representativePlan.Plan;
      const metric = measurement(page.representativePlan);
      rows.push(
        `| ${query.name} | ${page.position} | ${page.page === null ? "—" : page.page.toLocaleString()} | ${page.offset.toLocaleString()} | ${page.expectedReturnedRows.toLocaleString()} | ${page.medianExecutionMs.toFixed(3)} | ${metric.sharedHitBlocks}/${metric.sharedReadBlocks} | ${metric.tempReadBlocks}/${metric.tempWrittenBlocks} | ${String(root["Node Type"] ?? "?")} | ${findSortMethod(root) ?? "none"} |`,
      );
    }
  }
  for (const query of report.nonPagedQueries) {
    const representative = query.runs[Math.floor(query.runs.length / 2)];
    if (!representative) throw new Error(`Missing representative sample for ${query.name}`);
    rows.push(
      `| ${query.name} | full scan | — | — | — | ${query.medianExecutionMs.toFixed(3)} | ${representative.sharedHitBlocks}/${representative.sharedReadBlocks} | ${representative.tempReadBlocks}/${representative.tempWrittenBlocks} | ${representative.rootNode} | ${representative.sortMethod ?? "none"} |`,
    );
  }
  return rows.join("\n");
}

async function benchmark(client: ReturnType<typeof postgres>, rows: number, runs: number) {
  await assertBenchmarkInstance(client);
  const db = createDatabase(client);
  const counts = await validateSeed(client, rows);
  await client.unsafe("SET track_io_timing = on");
  await client.unsafe("SET statement_timeout = '5min'");

  const [server] = await client<{
    version: string;
    version_num: string;
    database: string;
    shared_buffers: string;
    work_mem: string;
    effective_cache_size: string;
    max_parallel_workers_per_gather: string;
    track_io_timing: string;
    jit: string;
    max_wal_size: string;
    checkpoint_timeout: string;
  }[]>`
    SELECT version(), current_setting('server_version_num') AS version_num,
      current_database() AS database,
      current_setting('shared_buffers') AS shared_buffers,
      current_setting('work_mem') AS work_mem,
      current_setting('effective_cache_size') AS effective_cache_size,
      current_setting('max_parallel_workers_per_gather') AS max_parallel_workers_per_gather,
      current_setting('track_io_timing') AS track_io_timing,
      current_setting('jit') AS jit,
      current_setting('max_wal_size') AS max_wal_size,
      current_setting('checkpoint_timeout') AS checkpoint_timeout
  `;
  if (!server) throw new Error("Could not read PostgreSQL benchmark settings");
  const indexes = await client<{
    tablename: string;
    indexname: string;
    indexdef: string;
  }[]>`
    SELECT tablename, indexname, indexdef
    FROM pg_indexes
    WHERE schemaname = 'public'
      AND tablename IN ('products', 'orders', 'jobs', 'deliverables', 'bookings')
    ORDER BY tablename, indexname
  `;

  const queries: QuerySpec[] = querySpecs(db);
  const measuredQueries = [];
  console.log(`Measuring ${queries.length} paginated query shapes, ${runs} runs/window plus one warm-up`);
  for (const spec of queries) {
    const total = await countRows(client, spec);
    console.log(`${spec.name}: ${total.toLocaleString()} matching rows`);
    measuredQueries.push(await measureCase(client, spec, total, runs));
  }

  const queueSummary = db
    .select({
      queue: jobs.queue,
      status: jobs.status,
      count: sql<number>`count(*)::int`,
    })
    .from(jobs)
    .groupBy(jobs.queue, jobs.status);
  const nonPagedQueries = [
    await measureNonPagedQuery(
      client,
      "jobs.queue_health_summary",
      "Admin jobs route grouped queue/status count, independent of the pager",
      queueSummary,
      runs,
    ),
  ];

  const report = {
    metadata: {
      timestampUtc: new Date().toISOString(),
      sourceCommit: process.env.ISS144_SOURCE_SHA ?? "not-provided",
      database: "iss144_bench",
      databaseHost: "127.0.0.1",
      databasePort: 5543,
      serverVersion: server.version,
      serverVersionNum: server.version_num,
      nodeVersion: process.version,
      platform: process.platform,
      architecture: process.arch,
      pageSize: PAGE_SIZE,
      routeMaxPage: 1_000_000,
      measuredRunsPerWindow: runs,
      warmupsPerWindow: 1,
      syntheticRowsPerPrimaryListTable: rows,
      hotCustomerOrdersAndDeliverables: Math.floor((rows * HOT_ORDERS_PERCENT) / 100),
      hotCustomerBookings: BOOKING_ROWS,
      counts,
      settings: {
        sharedBuffers: server.shared_buffers,
        workMem: server.work_mem,
        effectiveCacheSize: server.effective_cache_size,
        maxParallelWorkersPerGather: server.max_parallel_workers_per_gather,
        trackIoTiming: server.track_io_timing,
        jit: server.jit,
        maxWalSize: server.max_wal_size,
        checkpointTimeout: server.checkpoint_timeout,
      },
      indexes,
      assumptions: [
        "Synthetic, deterministic data; no customer or production rows.",
        "One variant and inventory row per product; 10% of orders/deliverables belong to one hot customer.",
        "100,000 bookings belong to the hot customer; 1,000 total synthetic users.",
        "No performance budget was agreed before this exploratory run.",
        "PostgreSQL 19 sandbox results are not PostgreSQL 16 or production evidence.",
        "API offset endpoints are excluded from this initial route-query sample.",
      ],
    },
    queries: measuredQueries,
    nonPagedQueries,
  };

  const outputPath = await prepareOutputPath(process.env.ISS144_OUTPUT_PATH ?? DEFAULT_OUTPUT);
  await writeFile(outputPath, `${JSON.stringify(report, null, 2)}\n`, "utf8");
  console.log("\nExploratory result summary (median EXPLAIN ANALYZE execution time):");
  console.log(summaryRows(report));
  console.log(`\nFull raw EXPLAIN JSON saved outside the repository: ${outputPath}`);
}

async function benchmarkApi(client: ReturnType<typeof postgres>, rows: number, runs: number) {
  await assertBenchmarkInstance(client);
  const db = createDatabase(client);
  const counts = await validateSeed(client, rows, true);
  const [assignedRow] = await client<{ count: string | number }[]>`
    SELECT count(*)::bigint AS count
    FROM orders
    WHERE assigned_to_user_id = ${COLLABORATOR_ID}::uuid
  `;
  const assignedOrders = Number(assignedRow?.count ?? -1);
  if (assignedOrders !== Math.floor(rows / 10)) {
    throw new Error(
      `Expected ${Math.floor(rows / 10)} collaborator-assigned orders, found ${assignedOrders}`,
    );
  }

  await client.unsafe("SET track_io_timing = on");
  await client.unsafe("SET statement_timeout = '5min'");
  const [server] = await client<{
    version: string;
    version_num: string;
    database: string;
    shared_buffers: string;
    work_mem: string;
    effective_cache_size: string;
    max_parallel_workers_per_gather: string;
    track_io_timing: string;
    jit: string;
    max_wal_size: string;
    checkpoint_timeout: string;
  }[]>`
    SELECT version(), current_setting('server_version_num') AS version_num,
      current_database() AS database,
      current_setting('shared_buffers') AS shared_buffers,
      current_setting('work_mem') AS work_mem,
      current_setting('effective_cache_size') AS effective_cache_size,
      current_setting('max_parallel_workers_per_gather') AS max_parallel_workers_per_gather,
      current_setting('track_io_timing') AS track_io_timing,
      current_setting('jit') AS jit,
      current_setting('max_wal_size') AS max_wal_size,
      current_setting('checkpoint_timeout') AS checkpoint_timeout
  `;
  if (!server || server.database !== "iss144_bench" || !server.version.includes("PostgreSQL 19.0")) {
    throw new Error("API benchmark requires the verified PostgreSQL 19 disposable database");
  }
  const indexes = await client<{
    tablename: string;
    indexname: string;
    indexdef: string;
  }[]>`
    SELECT tablename, indexname, indexdef
    FROM pg_indexes
    WHERE schemaname = 'public'
      AND tablename IN ('products', 'product_images', 'product_variants', 'orders', 'jobs', 'deliverables', 'bookings')
    ORDER BY tablename, indexname
  `;

  const specs = apiQuerySpecs(db);
  const measuredQueries = [];
  console.log(
    `Measuring ${specs.length} admin API SQL offset shapes at the maximum supported limit (${API_MAX_LIMIT}); ${runs} runs/window plus one warm-up`,
  );
  for (const spec of specs) {
    const total = await countRows(client, spec);
    console.log(`${spec.name}: ${total.toLocaleString()} matching rows`);
    measuredQueries.push(await measureCase(client, spec, total, runs));
  }

  const [assignedBookingsRow] = await client<{ count: string | number }[]>`
    SELECT count(*)::bigint AS count
    FROM bookings
    WHERE collaborator_id = ${COLLABORATOR_ID}::uuid
  `;
  const assignedBookings = Number(assignedBookingsRow?.count ?? -1);
  if (assignedBookings !== BOOKING_ROWS) {
    throw new Error(
      `Expected ${BOOKING_ROWS} collaborator-owned sessions, found ${assignedBookings}`,
    );
  }
  const collaboratorOrderBase = db
    .select()
    .from(orders)
    .where(eq(orders.assignedToUserId, COLLABORATOR_ID))
    .orderBy(desc(orders.createdAt), desc(orders.id))
    .limit(2_147_483_647)
    .offset(0);
  const collaboratorSessionBase = db
    .select()
    .from(bookings)
    .where(eq(bookings.collaboratorId, COLLABORATOR_ID))
    .orderBy(desc(bookings.scheduledStartAt), desc(bookings.id))
    .limit(2_147_483_647)
    .offset(0);
  const nonPagedQueries = [
    {
      ...(await measureNonPagedQuery(
        client,
        "api.orders.collaborator.base_load",
        "GET /api/v1/admin/orders collaborator branch base SQL; loads all assigned orders before in-memory status/search filtering and offset/limit slice; excludes per-order order_items and order_addresses queries",
        collaboratorOrderBase,
        runs,
      )),
      sourceRows: assignedOrders,
    },
    {
      ...(await measureNonPagedQuery(
        client,
        "api.sessions.collaborator.base_load",
        "GET /api/v1/admin/sessions collaborator branch base SQL; loads all own sessions; route currently ignores query limit/offset and filters status in JavaScript",
        collaboratorSessionBase,
        runs,
      )),
      sourceRows: assignedBookings,
    },
  ];

  const report = {
    metadata: {
      timestampUtc: new Date().toISOString(),
      sourceCommit: process.env.ISS144_SOURCE_SHA ?? "not-provided",
      database: "iss144_bench",
      databaseHost: "127.0.0.1",
      databasePort: 5543,
      serverVersion: server.version,
      serverVersionNum: server.version_num,
      nodeVersion: process.version,
      platform: process.platform,
      architecture: process.arch,
      endpointScope: [
        "GET /api/v1/admin/products",
        "GET /api/v1/admin/orders",
        "GET /api/v1/admin/sessions",
      ],
      apiDefaultLimit: API_DEFAULT_LIMIT,
      apiMaximumLimit: API_MAX_LIMIT,
      apiTestedSafeIntegerOffset: API_TESTED_SAFE_INTEGER_OFFSET,
      uiMaximumPageEquivalentOffset: UI_MAX_ROUTE_OFFSET,
      measuredRunsPerWindow: runs,
      warmupsPerWindow: 1,
      syntheticRowsPerPrimaryListTable: rows,
      productImages: rows,
      collaboratorAssignedOrders: assignedOrders,
      collaboratorSessions: assignedBookings,
      counts,
      settings: {
        sharedBuffers: server.shared_buffers,
        workMem: server.work_mem,
        effectiveCacheSize: server.effective_cache_size,
        maxParallelWorkersPerGather: server.max_parallel_workers_per_gather,
        trackIoTiming: server.track_io_timing,
        jit: server.jit,
        maxWalSize: server.max_wal_size,
        checkpointTimeout: server.checkpoint_timeout,
      },
      indexes,
      assumptions: [
        "Synthetic, deterministic data; no customer or production rows.",
        "One synthetic image per product was added for API catalog projections; one variant/inventory row per product.",
        "10% of orders are assigned to the synthetic collaborator; all 100,000 seeded bookings are assigned to that collaborator.",
        "The API accepts integer offsets with no upper bound in its Zod schemas; Number.MAX_SAFE_INTEGER is accepted as a safe integer and remains within PostgreSQL bigint range.",
        "Queries were captured at the API maximum limit (200), not as HTTP/request p95.",
        "PostgreSQL 19 sandbox results are exploratory and are not PostgreSQL 16 or production evidence.",
      ],
    },
    queries: measuredQueries,
    nonPagedQueries,
  };

  const outputPath = await prepareOutputPath(process.env.ISS144_OUTPUT_PATH ?? DEFAULT_API_OUTPUT);
  await writeFile(outputPath, `${JSON.stringify(report, null, 2)}\n`, "utf8");
  console.log("\nExploratory admin API result summary (median EXPLAIN ANALYZE execution time):");
  console.log(summaryRows(report));
  console.log(`\nFull raw EXPLAIN JSON saved outside the repository: ${outputPath}`);
}

async function main() {
  const [mode, ...options] = process.argv.slice(2);
  if (mode !== "--seed" && mode !== "--seed-api" && mode !== "--measure" && mode !== "--measure-api") {
    throw new Error(
      "Usage: tsx scripts/benchmarks/iss144-admin-pagination.ts --seed|--seed-api|--measure|--measure-api",
    );
  }
  const rows = positiveInteger(process.env.ISS144_ROWS, DEFAULT_ROWS, "ISS144_ROWS");
  if (rows > MAX_ROWS) throw new Error(`ISS144_ROWS cannot exceed ${MAX_ROWS.toLocaleString()}`);
  if (rows < BOOKING_ROWS * 10) {
    throw new Error(
      `ISS144_ROWS must be at least ${(BOOKING_ROWS * 10).toLocaleString()} so every synthetic booking references a seeded order`,
    );
  }
  const runs = positiveInteger(process.env.ISS144_RUNS, 3, "ISS144_RUNS");
  if (runs > MAX_RUNS) throw new Error(`ISS144_RUNS cannot exceed ${MAX_RUNS}`);
  if (options.length) throw new Error(`Unexpected arguments: ${options.join(" ")}`);

  const url = benchmarkUrl();
  const client = postgres(url, {
    max: 1,
    connect_timeout: 5,
    idle_timeout: 10,
    onnotice: () => {},
  });
  try {
    if (mode === "--seed") await seed(client, rows);
    else if (mode === "--seed-api") await seedApiExtensions(client, rows);
    else if (mode === "--measure") await benchmark(client, rows, runs);
    else await benchmarkApi(client, rows, runs);
  } finally {
    await client.end({ timeout: 5 });
  }
}

main().catch((error) => {
  console.error("ISS-144 benchmark failed:", error);
  process.exitCode = 1;
});
