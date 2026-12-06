import "server-only";
import { unstable_cache } from "next/cache";
import { eq } from "drizzle-orm";
import { db, type Database } from "@/infrastructure/db/client";
import { adminAuditLog, appSettings } from "@/infrastructure/db/schema";
import { can } from "@/modules/auth/permissions";
import type { CurrentUser } from "@/modules/auth/service";
import {
  ADMIN_SETTINGS,
  ADMIN_SETTINGS_BY_KEY,
  CONFIGURATION_KEY,
  SETTINGS_CACHE_TAG,
  type AdminSettingDefinition,
} from "./registry";
import { coerceSetting, resolveAdminSettings, type RawSettingState, type ResolvedSetting } from "./values";

/**
 * ISS-182: read/write the admin-editable configuration.
 *
 * Storage reuses the existing `app_settings` key/value table under one row
 * (`configuration`), so this work needs no migration. Caching mirrors
 * `src/config/legal.ts`: a short TTL bounds a temporarily unavailable database,
 * and a single tag lets a write invalidate every reader at once.
 *
 * Reads never throw into a page. A failed read resolves to the environment
 * defaults, which is the pre-existing behaviour and therefore no worse.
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

/** Fully resolved settings with their provenance, for the admin screen. */
export const getResolvedSettings = async (): Promise<Map<string, ResolvedSetting>> => {
  const state: RawSettingState = { stored: await getStoredConfiguration(), env: process.env };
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

export type SettingsUpdateErrorCode = "forbidden" | "unknown_setting" | "invalid" | "unavailable";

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
      // `FOR UPDATE` keeps two admins saving different tabs from losing keys.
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
        if (before === value) continue;
        next[key] = value;
        changes.push({ key, before, after: value });
      }
      if (changes.length === 0) return [];

      if (rows.length === 0) {
        await tx.insert(appSettings).values({ key: CONFIGURATION_KEY, value: next });
      } else {
        await tx
          .update(appSettings)
          .set({ value: next, updatedAt: new Date() })
          .where(eq(appSettings.key, CONFIGURATION_KEY));
      }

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
