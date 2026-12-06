import "server-only";
import { getSettingValues } from "./service";

/**
 * ISS-182: the generated-deliverables module switch.
 *
 * Before this change `MODULE_GENERATED_DELIVERABLES` was declared in both env
 * templates and validated by `scripts/check-env-contract.ts`, but no runtime
 * code read it: the module was effectively gated on "is an LLM key present".
 * That made "enable selling this product" a redeploy, and made the flag a lie.
 *
 * The switch is now a resolved admin setting, so it takes effect on the next
 * request. Its default is off and nothing seeds it on:
 *
 *  - the environment only supplies the *default* (`MODULE_GENERATED_DELIVERABLES`),
 *  - a stored admin value always wins,
 *  - with neither, the module is off.
 */

export interface ModulePolicy {
  enabled: boolean;
  /** Why it is enabled or not, for the admin UI and for refusal messages. */
  reason: "enabled" | "disabled" | "missing_provider_key";
}

/**
 * Resolves whether generation may run.
 *
 * A module that is switched on but has no provider credential is reported as
 * `missing_provider_key` rather than enabled: the deterministic fallback exists
 * for tests, not for silently selling a product that produces no real output.
 */
export async function resolveModulePolicy(): Promise<ModulePolicy> {
  const settings = await getSettingValues();
  const enabled = settings["module.generatedDeliverables"] === true;
  if (!enabled) return { enabled: false, reason: "disabled" };

  const apiKey = process.env.LLM_API_KEY?.trim();
  const baseUrl = String(settings["llm.baseUrl"] ?? "");
  const isLocal = /localhost|127\.0\.0\.1|::1/.test(baseUrl);
  if (!apiKey && !isLocal) return { enabled: false, reason: "missing_provider_key" };

  return { enabled: true, reason: "enabled" };
}

/** Convenience boolean for render paths that only need to hide/show an option. */
export async function isGeneratedDeliverablesEnabled(): Promise<boolean> {
  return (await resolveModulePolicy()).enabled;
}
