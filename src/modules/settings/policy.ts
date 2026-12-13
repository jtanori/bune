import "server-only";
import { getEffectiveLlmConfig } from "@/modules/settings/runtime";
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

  // ISS-229: this function no longer decides what "configured" means. It used to
  // re-derive the credential check from the raw base URL with a regex that accepted
  // `https://localhost.evil.example.com` and rejected `host.docker.internal`, while
  // the adapter could disagree in the other direction — so the module could be
  // enabled without a key and then fail, or be refused while the adapter was ready.
  // The credential state now comes from `getEffectiveLlmConfig()`, the same resolved
  // config the adapter is built from (admin setting > env > default, ADR-035), which
  // also covers the legacy `OPENAI_API_KEY` alias this function used to ignore.
  //
  // Ordering is deliberate and preserved: `disabled` wins over
  // `missing_provider_key`. A module that is off is not misconfigured.
  const config = await getEffectiveLlmConfig();
  if (!config.isConfigured) return { enabled: false, reason: "missing_provider_key" };

  return { enabled: true, reason: "enabled" };
}

/** Convenience boolean for render paths that only need to hide/show an option. */
export async function isGeneratedDeliverablesEnabled(): Promise<boolean> {
  return (await resolveModulePolicy()).enabled;
}
