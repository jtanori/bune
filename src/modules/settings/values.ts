import { ADMIN_SETTINGS, type AdminSettingDefinition } from "./registry";

type EnvMap = Record<string, string | undefined>;

/**
 * ISS-182: value resolution for admin-editable settings.
 *
 * Precedence, highest first:
 *   1. the stored admin configuration row (`app_settings.configuration`)
 *   2. the environment variable that seeds it (`envVar`)
 *   3. the registry `fallback`
 *
 * The environment is deliberately a *default*, not an override. An operator who
 * turns the generated-deliverables module on in the admin UI must not be
 * silently switched back off by a `MODULE_GENERATED_DELIVERABLES=false` left in
 * Vercel, because that is exactly the redeploy-to-change-a-policy trap this
 * work removes.
 *
 * This module is pure: callers pass the stored values and the environment in.
 */

export type ConfigValues = Record<string, unknown>;

export interface RawSettingState {
  /** Values actually stored in `app_settings.configuration`. */
  stored: ConfigValues;
  /** Environment used to seed defaults. */
  env?: EnvMap;
}

export interface ResolvedSetting {
  key: string;
  /** The value runtime code should use. */
  value: unknown;
  /** Where that value came from, for the admin UI to show honestly. */
  source: "stored" | "env" | "fallback";
  /** True when the stored value failed validation and had to be ignored. */
  invalid?: boolean;
}

/**
 * Coerce one raw value (from either the DB or the environment) through the
 * setting's schema. Returns `undefined` when the value cannot be coerced, so
 * callers can fall through to the next source instead of crashing a page.
 */
export function coerceSetting(definition: AdminSettingDefinition, raw: unknown): unknown {
  if (raw === undefined || raw === null) return undefined;
  if (typeof raw === "string" && raw.trim().length === 0) return undefined;
  const result = definition.schema.safeParse(raw);
  return result.success ? result.data : undefined;
}

/** The environment-seeded default for one setting, or the registry fallback. */
export function envDefaultFor(definition: AdminSettingDefinition, env: EnvMap = process.env): unknown {
  if (definition.envVar) {
    const coerced = coerceSetting(definition, env[definition.envVar]);
    if (coerced !== undefined) return coerced;
  }
  return definition.fallback;
}

/**
 * Resolve every admin setting to the value runtime code should use.
 *
 * A stored value that fails validation is reported as `invalid` rather than
 * silently replaced, so the admin screen can show "stored value is invalid,
 * using the environment default" instead of pretending nothing happened.
 */
export function resolveAdminSettings(input: RawSettingState): Map<string, ResolvedSetting> {
  const env = input.env ?? process.env;
  const resolved = new Map<string, ResolvedSetting>();

  for (const definition of ADMIN_SETTINGS) {
    if (Object.prototype.hasOwnProperty.call(input.stored, definition.key)) {
      const coerced = coerceSetting(definition, input.stored[definition.key]);
      if (coerced !== undefined) {
        resolved.set(definition.key, { key: definition.key, value: coerced, source: "stored" });
        continue;
      }
      if (definition.envVar && env[definition.envVar] !== undefined) {
        const fromEnv = coerceSetting(definition, env[definition.envVar]);
        if (fromEnv !== undefined) {
          resolved.set(definition.key, {
            key: definition.key,
            value: fromEnv,
            source: "env",
            invalid: true,
          });
          continue;
        }
      }
      resolved.set(definition.key, {
        key: definition.key,
        value: definition.fallback,
        source: "fallback",
        invalid: true,
      });
      continue;
    }

    if (definition.envVar && env[definition.envVar] !== undefined) {
      const fromEnv = coerceSetting(definition, env[definition.envVar]);
      if (fromEnv !== undefined) {
        resolved.set(definition.key, { key: definition.key, value: fromEnv, source: "env" });
        continue;
      }
    }

    resolved.set(definition.key, {
      key: definition.key,
      value: definition.fallback,
      source: "fallback",
    });
  }

  return resolved;
}

/** Convenience: the resolved value map with sources dropped. */
export function resolvedValues(resolved: Map<string, ResolvedSetting>): Record<string, unknown> {
  const values: Record<string, unknown> = {};
  for (const [key, entry] of resolved) values[key] = entry.value;
  return values;
}
