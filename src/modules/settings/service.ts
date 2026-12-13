import "server-only";
import { unstable_cache } from "next/cache";
import { eq, sql } from "drizzle-orm";
import { findHeroChoice } from "@/modules/catalog/featured";
import { db, type Database } from "@/infrastructure/db/client";
import { adminAuditLog, appSettings } from "@/infrastructure/db/schema";
import { createLogger } from "@/infrastructure/logging/logger";
import { can } from "@/modules/auth/permissions";
import type { CurrentUser } from "@/modules/auth/service";
import {
  ADMIN_SETTINGS,
  ADMIN_SETTINGS_BY_KEY,
  CONFIGURATION_KEY,
  HERO_PRODUCT_KEY,
  heroProductSchema,
  SETTINGS_CACHE_TAG,
  type AdminSettingDefinition,
} from "./registry";
import {
  coerceSetting,
  resolveAdminSettings,
  type RawSettingState,
  type ResolvedSetting,
} from "./values";

/**
 * ISS-182: read/write the admin-editable configuration.
 *
 * Storage reuses the existing `app_settings` key/value table under one row
 * (`configuration`), so this work needs no migration. Caching mirrors
 * `src/config/legal.ts`: a short TTL bounds a temporarily unavailable database,
 * and a single tag lets a write invalidate every reader at once.
 *
 * Cached policy reads degrade to defaults on failure. Live editors and the
 * storefront pin read directly, without substituting cached state for a fresh read.
 */

export type SettingValues = Record<string, unknown>;

async function readStoredConfiguration(database: Database): Promise<SettingValues> {
  const rows = await database
    .select({ value: appSettings.value })
    .from(appSettings)
    .where(eq(appSettings.key, CONFIGURATION_KEY))
    .limit(1);
  const stored = rows[0]?.value;
  return stored && typeof stored === "object" ? (stored as SettingValues) : {};
}

const cachedStoredConfiguration = unstable_cache(
  async () => readStoredConfiguration(db),
  ["settings-configuration-v1"],
  { tags: [SETTINGS_CACHE_TAG], revalidate: 60 },
);

/**
 * The stored configuration.
 *
 * Deliberately NOT wrapped in React's `cache()`. Outside a request/render store
 * that helper is a process-wide memo, not a request-scoped one — which made the
 * resolved settings permanent for the lifetime of the process. In production
 * that is merely redundant (unstable_cache already caches), but in the test
 * suite, where `isolate: false` runs every integration file in one process, it
 * meant the first reader of the configuration decided the answer for every
 * later suite. The symptom was maddening: tests passed alone, failed together,
 * and failed differently on each run. `unstable_cache` alone gives the same
 * cross-request behaviour with correct tag invalidation and a bounded TTL.
 */
export const getStoredConfiguration = async (): Promise<SettingValues> => {
  try {
    return await cachedStoredConfiguration();
  } catch {
    // Configuration is a page-level convenience; an outage must degrade to the
    // environment defaults rather than break every admin screen.
    return {};
  }
};

const heroLogger = createLogger("storefront.hero");
let heroOutageReported = false;

/** Public home only. Never use the fallback as the editor's observed selection. */
export async function getHeroProductId(database = db): Promise<string> {
  let selection: unknown;
  try {
    const [row] = await database
      .select({ selection: sql<unknown>`${appSettings.value} -> ${HERO_PRODUCT_KEY}::text` })
      .from(appSettings)
      .where(eq(appSettings.key, CONFIGURATION_KEY));
    selection = row?.selection;
  } catch {
    // Suppress repeated diagnostics, not reads. Never log SQL, settings or the pin.
    if (!heroOutageReported) {
      heroOutageReported = true;
      heroLogger.warn("Featured product selection unavailable; using automatic ranking");
    }
    return "auto";
  }
  heroOutageReported = false;
  return heroProductSchema.safeParse(selection).data ?? "auto";
}

/** Editors need a fresh snapshot. Don't let a failed read present defaults as saved state. */
export const getResolvedSettings = async (options?: {
  fresh: boolean;
}): Promise<Map<string, ResolvedSetting>> => {
  const state: RawSettingState = {
    stored: options?.fresh ? await readStoredConfiguration(db) : await getStoredConfiguration(),
    env: process.env,
  };
  return resolveAdminSettings(state);
};

/** Convenience accessor: resolved values only. */
export async function getSettingValues(): Promise<SettingValues> {
  const resolved = await getResolvedSettings();
  const values: SettingValues = {};
  for (const [key, entry] of resolved) values[key] = entry.value;
  return values;
}

/** One resolved value, or the setting's fallback. */
export async function getSetting<T = unknown>(key: string): Promise<T> {
  const resolved = await getResolvedSettings();
  const entry = resolved.get(key);
  if (entry) return entry.value as T;
  const definition = ADMIN_SETTINGS_BY_KEY.get(key);
  return definition?.fallback as T;
}

// ---------------------------------------------------------------------------
// Writes
// ---------------------------------------------------------------------------

export interface SettingChange {
  key: string;
  before: unknown;
  after: unknown;
}

export type SettingsUpdateErrorCode =
  "forbidden" | "unknown_setting" | "invalid" | "conflict" | "unavailable";

export class SettingsUpdateError extends Error {
  constructor(
    public readonly code: SettingsUpdateErrorCode,
    message: string,
    public readonly fields: string[] = [],
  ) {
    super(message);
    this.name = "SettingsUpdateError";
  }
}

export interface UpdateSettingsInput {
  actor: CurrentUser | null;
  changes: Record<string, unknown>;
  /** Original selection rendered to the editor, not a trusted authority. */
  expectedHeroProductId?: string;
  database?: Database;
}

/**
 * Persist admin configuration changes and write one audit row per changed key.
 *
 * A single row is updated (read-modify-write under a transaction) so two
 * concurrent saves cannot each drop the other's keys. Every field is validated
 * against its schema before anything is written: a partially applied
 * configuration is worse than a rejected one.
 */
export async function updateSettings(input: UpdateSettingsInput): Promise<SettingChange[]> {
  const { actor } = input;
  // Checked with `can` rather than `assertCan` so a permission failure carries
  // the `forbidden` code: the server action maps codes to messages, and a plain
  // throw would be reported to the operator as "database unavailable".
  if (!actor || !can(actor.role, "settings:manage")) {
    throw new SettingsUpdateError("forbidden", "Forbidden");
  }

  const database = input.database ?? db;
  const keys = Object.keys(input.changes);
  if (keys.length === 0) return [];
  const heroEdit = keys.includes(HERO_PRODUCT_KEY);
  const expected = heroProductSchema.safeParse(input.expectedHeroProductId);
  if (heroEdit && (keys.length !== 1 || !expected.success)) {
    throw new SettingsUpdateError("invalid", "Invalid hero edit", [HERO_PRODUCT_KEY]);
  }

  // Validate everything up front.
  const normalized = new Map<string, unknown>();
  const invalid: string[] = [];
  const unknown: string[] = [];
  for (const key of keys) {
    const definition = ADMIN_SETTINGS_BY_KEY.get(key);
    if (!definition) {
      unknown.push(key);
      continue;
    }
    const coerced = coerceSetting(definition, input.changes[key]);
    if (coerced === undefined) {
      invalid.push(key);
      continue;
    }
    normalized.set(key, coerced);
  }
  if (unknown.length > 0) {
    throw new SettingsUpdateError("unknown_setting", "Unknown setting", unknown);
  }
  if (invalid.length > 0) {
    throw new SettingsUpdateError("invalid", "Invalid setting value", invalid);
  }

  try {
    return await database.transaction(async (tx) => {
      // A first save has no row to lock. Materialize it conflict-safely before
      // FOR UPDATE so simultaneous first saves also merge disjoint keys.
      // Reset alone never needs to create a row: no row already means automatic.
      if (normalized.get(HERO_PRODUCT_KEY) !== "auto") {
        await tx
          .insert(appSettings)
          .values({ key: CONFIGURATION_KEY, value: {} })
          .onConflictDoNothing();
      }
      const rows = await tx
        .select({ value: appSettings.value })
        .from(appSettings)
        .where(eq(appSettings.key, CONFIGURATION_KEY))
        .for("update")
        .limit(1);
      const stored = (rows[0]?.value ?? {}) as SettingValues;
      const next: SettingValues = { ...stored };

      const changes: SettingChange[] = [];
      for (const [key, value] of normalized) {
        const before = stored[key];
        if (key === HERO_PRODUCT_KEY) {
          const current = heroProductSchema.safeParse(before).data ?? "auto";
          if (value !== current && expected.data !== current) {
            throw new SettingsUpdateError("conflict", "Hero selection changed", [key]);
          }
          if (value !== "auto" && !(await findHeroChoice(String(value), tx))) {
            throw new SettingsUpdateError("invalid", "Product not available", [key]);
          }
          if (before === undefined && value === "auto") continue;
        }
        if (before === value) continue;
        next[key] = value;
        changes.push({ key, before, after: value });
      }
      if (changes.length === 0) return [];

      await tx
        .update(appSettings)
        .set({ value: next, updatedAt: new Date() })
        .where(eq(appSettings.key, CONFIGURATION_KEY));

      for (const change of changes) {
        await tx.insert(adminAuditLog).values({
          actorUserId: actor.id,
          action: "settings.updated",
          entityType: "settings",
          entityId: change.key,
          before: { value: redactForAudit(change.key, change.before) },
          after: { value: redactForAudit(change.key, change.after) },
        });
      }

      return changes;
    });
  } catch (error) {
    if (error instanceof SettingsUpdateError) throw error;
    throw new SettingsUpdateError("unavailable", "Settings could not be saved right now.");
  }
}

/**
 * Sensitive values are never written to the audit trail in clear text. None of
 * the admin settings are secrets today (secrets are env-only by design), but
 * this guard means adding one later cannot leak it into an append-only table.
 */
function redactForAudit(key: string, value: unknown): unknown {
  if (value === undefined) return null;
  const definition = ADMIN_SETTINGS_BY_KEY.get(key);
  if (definition?.sensitive) return "[redacted]";
  return value;
}

/** Settings that are inert until explicitly enabled, for the admin warning UI. */
export function safeDefaultOffSettings(): readonly AdminSettingDefinition[] {
  return ADMIN_SETTINGS.filter((entry) => entry.safeDefaultOff);
}
