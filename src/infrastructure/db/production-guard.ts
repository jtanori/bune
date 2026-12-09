import { runtimeDatabaseUrl } from "./urls";

type Env = NodeJS.ProcessEnv | Record<string, string | undefined>;

export class ProductionGuardError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ProductionGuardError";
  }
}

export function isLocalDatabaseUrl(url: string): boolean {
  if (!url) return false;
  try {
    // `URL.hostname` keeps the brackets around an IPv6 literal, so `[::1]`
    // never matched the bare `::1` this used to compare against.
    const host = new URL(url).hostname.toLowerCase().replace(/^\[(.*)\]$/, "$1");
    return host === "localhost" || host === "127.0.0.1" || host === "::1" || host === "0.0.0.0";
  } catch {
    return /(?:^|[/:@])(localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\])(?:[/:]|$)/i.test(url);
  }
}

/**
 * "Production" means `NODE_ENV=production` OR a non-local target database.
 * The URL classification takes precedence over the environment: a laptop or
 * runner pointed at the production database is still blocked (ISS-128 §J).
 */
export function isProductionClassified(
  url: string = runtimeDatabaseUrl(),
  env: Env = process.env,
): boolean {
  if (env.NODE_ENV === "production") return true;
  if (!url) return false;
  if (!/^postgres(ql)?:\/\//i.test(url)) return false;
  return !isLocalDatabaseUrl(url);
}

export function assertDemoSeedAllowed(
  scriptName: string,
  options: { clean?: boolean; url?: string; env?: Env } = {},
): void {
  const env = options.env ?? process.env;
  const url = options.url ?? runtimeDatabaseUrl(env);
  if (!isProductionClassified(url, env)) return;

  if (options.clean) {
    throw new ProductionGuardError(
      `${scriptName}: --clean is always blocked against a production-classified database`,
    );
  }
  if (env.ALLOW_DEMO_SEED !== "true") {
    throw new ProductionGuardError(
      `${scriptName}: refusing to run development seeds against a production-classified database. ` +
        `Use the owner claim flow or db:seed:legal, or set ALLOW_DEMO_SEED=true explicitly.`,
    );
  }
}

export function assertAdminCreateAllowed(
  scriptName: string,
  options: { url?: string; env?: Env } = {},
): void {
  const env = options.env ?? process.env;
  const url = options.url ?? runtimeDatabaseUrl(env);
  if (isProductionClassified(url, env)) {
    throw new ProductionGuardError(
      `${scriptName}: refusing to create or modify credentials against a production-classified database. ` +
        `Use the owner claim flow for the first owner.`,
    );
  }
}
