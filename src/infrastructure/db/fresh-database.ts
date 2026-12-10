import postgres from "postgres";
import { postgresJsConnectionString } from "./urls";

/**
 * What a database looks like before the first migration.
 *
 * The migration guard and release preflight must distinguish a genuinely new
 * database from an existing one whose journal is missing or damaged. Both
 * checks live here so they cannot drift apart.
 */
export interface FreshDatabaseState {
  journalExists: boolean;
  /** Tables, partitioned tables, views, matviews, and foreign tables in public. */
  publicRelations: number;
}

/** Reads the two facts without assuming the drizzle schema exists. */
export async function inspectFreshDatabase(sql: postgres.Sql): Promise<FreshDatabaseState> {
  const [row] = await sql<
    { journal: string | null; public_relations: number }[]
  >`select to_regclass('drizzle.__drizzle_migrations')::text as journal,
      (select count(*)::int
       from pg_class c
       join pg_namespace n on n.oid = c.relnamespace
       where n.nspname = 'public'
         and c.relkind in ('r', 'p', 'v', 'm', 'f')) as public_relations`;
  return {
    journalExists: Boolean(row?.journal),
    publicRelations: Number(row?.public_relations ?? 0),
  };
}

/**
 * A fresh install has no journal and no application relations. Any public
 * relation makes the absent journal ambiguous and must stay blocked.
 */
export function isFreshEmptyState(state: FreshDatabaseState): boolean {
  return !state.journalExists && state.publicRelations === 0;
}

/** Read-only probe for preflight, which does not already hold a client. */
export async function isFreshEmptyDatabaseUrl(url: string): Promise<boolean> {
  const sql = postgres(postgresJsConnectionString(url), {
    max: 1,
    prepare: false,
    connect_timeout: 5,
    onnotice: () => {},
    connection: { statement_timeout: 10000, default_transaction_read_only: true },
  });
  try {
    return isFreshEmptyState(await inspectFreshDatabase(sql));
  } finally {
    await sql.end({ timeout: 2 });
  }
}
