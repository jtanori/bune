import { eq } from "drizzle-orm";
import { db } from "@/infrastructure/db/client";
import { appSettings } from "@/infrastructure/db/schema";
import { CONFIGURATION_KEY } from "@/modules/settings/registry";

/**
 * ISS-182 test fixture.
 *
 * Since ADR-035 the generated-deliverables module is gated on an admin setting
 * rather than on the mere presence of `LLM_API_KEY`. Integration tests that
 * exercise generation therefore have to enable it the way an operator would:
 * by writing the configuration row. This helper keeps that one line, instead of
 * each suite inventing its own seed.
 *
 * Suites using this must ALSO stub `next/cache` (see `tests/integration/
 * settings-configuration.test.ts`) because `unstable_cache` needs a Next
 * request store that Vitest does not provide.
 */

export interface SettingsSeed {
  [key: string]: unknown;
}

/** Merge values into the `configuration` row, creating it when absent. */
export async function seedSettings(values: SettingsSeed): Promise<void> {
  const [existing] = await db
    .select({ value: appSettings.value })
    .from(appSettings)
    .where(eq(appSettings.key, CONFIGURATION_KEY))
    .limit(1);

  const merged = { ...((existing?.value as SettingsSeed) ?? {}), ...values };
  if (existing) {
    await db
      .update(appSettings)
      .set({ value: merged, updatedAt: new Date() })
      .where(eq(appSettings.key, CONFIGURATION_KEY));
  } else {
    await db.insert(appSettings).values({ key: CONFIGURATION_KEY, value: merged });
  }
}

/**
 * Enable the generated-deliverables module with a permissive budget.
 *
 * The base URL defaults to a local endpoint: `isLocalBaseUrl` then reports the
 * provider as needing no key, and if any adapter does attempt a call it fails
 * immediately against 127.0.0.1 instead of waiting on real DNS/egress from a
 * test run. Suites that assert on the network path should override it.
 */
export async function enableGeneratedDeliverables(extra: SettingsSeed = {}): Promise<void> {
  await seedSettings({
    "module.generatedDeliverables": true,
    "llm.baseUrl": "http://127.0.0.1:11434/v1",
    "llm.timeoutMs": 1000,
    ...extra,
  });
}

/** Remove the configuration row entirely, restoring safe-default-off. */
export async function resetSettings(): Promise<void> {
  await db.delete(appSettings).where(eq(appSettings.key, CONFIGURATION_KEY));
}
