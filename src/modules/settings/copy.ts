import type { AdminSettingDefinition } from "@/modules/settings/registry";

/**
 * ISS-182: operator-facing copy for admin settings.
 *
 * Every label and help string lives in the `Settings` namespace, because the
 * configuration screen is operator-facing UI and this repository requires
 * operator copy to be translated (`I18N-01`).
 *
 * Why an explicit map instead of `t(definition.labelKey)`:
 * `tests/helpers/i18n-scanner.ts` reports template-literal translator calls as
 * unresolved keys (`t(\`${x}\`)` → dynamic key → failure), and its allowlist is
 * deliberately empty — "prefer exhaustive literal mappings over dynamic keys".
 * `src/components/layout/footer.tsx` solves the same problem the same way.
 *
 * The cost of that convention is this file: adding an admin setting means
 * adding two catalog entries here. `tests/unit/settings-registry.test.ts`
 * fails if a setting has copy keys but no entry, so the map cannot drift.
 */
export interface SettingCopy {
  label: string;
  help: string;
}

export type SettingsTranslate = (key: string) => string;

/**
 * Which copy keys need to exist. The value is the translation *lookup*, not the
 * text: the source of truth for wording is `messages/*.json`.
 */
export const SETTING_COPY_KEYS: Readonly<Record<string, string>> = {
  "storefront.heroProductId": "Settings.heroProductLabel",
  "module.generatedDeliverables": "Settings.moduleGeneratedDeliverablesLabel",
  "llm.dailyTokenBudget": "Settings.llmDailyTokenBudgetLabel",
  "llm.maxTokensPerOrder": "Settings.llmMaxTokensPerOrderLabel",
  "llm.maxCompletionTokens": "Settings.llmMaxCompletionTokensLabel",
  "llm.costAlertPct": "Settings.llmCostAlertPctLabel",
  "llm.alertEmail": "Settings.llmAlertEmailLabel",
  "llm.model": "Settings.llmModelLabel",
  "llm.baseUrl": "Settings.llmBaseUrlLabel",
  "llm.temperature": "Settings.llmTemperatureLabel",
  "llm.timeoutMs": "Settings.llmTimeoutMsLabel",
  "llm.responseFormat": "Settings.llmResponseFormatLabel",
  "llm.authScheme": "Settings.llmAuthSchemeLabel",
  "email.fromAddress": "Settings.emailFromAddressLabel",
  "legal.smokeRoutesEnabled": "Settings.legalSmokeRoutesEnabledLabel",
};

/**
 * Resolve one setting's copy.
 *
 * A definition without copy keys is a programming error when it reaches a
 * renderer — it means something unrendered was passed to the UI. Throwing makes
 * that loud in tests and in development instead of rendering an empty label in
 * production. There is deliberately no English fallback: a silent fallback is
 * how untranslated strings survive for years.
 */
export function resolveSettingCopy(
  translation: SettingsTranslate,
  definition: Pick<AdminSettingDefinition, "key" | "labelKey" | "helpKey">,
): SettingCopy {
  if (!definition.labelKey || !definition.helpKey) {
    throw new Error(
      `Setting '${definition.key}' has no copy keys; it is not meant to be rendered.`,
    );
  }
  return {
    label: translation(definition.labelKey),
    help: translation(definition.helpKey),
  };
}

/**
 * The exhaustive literal lookup for the configuration screen.
 *
 * `translation` is a translator bound to the `Settings` namespace. Keeping the
 * calls literal is what lets the i18n scanner verify every key resolves.
 */
export function buildSettingCopyMap(translation: SettingsTranslate): Record<string, SettingCopy> {
  return {
    "storefront.heroProductId": {
      label: translation("Settings.heroProductLabel"),
      help: translation("Settings.heroProductHelp"),
    },
    "module.generatedDeliverables": {
      label: translation("Settings.moduleGeneratedDeliverablesLabel"),
      help: translation("Settings.moduleGeneratedDeliverablesHelp"),
    },
    "llm.dailyTokenBudget": {
      label: translation("Settings.llmDailyTokenBudgetLabel"),
      help: translation("Settings.llmDailyTokenBudgetHelp"),
    },
    "llm.maxTokensPerOrder": {
      label: translation("Settings.llmMaxTokensPerOrderLabel"),
      help: translation("Settings.llmMaxTokensPerOrderHelp"),
    },
    "llm.maxCompletionTokens": {
      label: translation("Settings.llmMaxCompletionTokensLabel"),
      help: translation("Settings.llmMaxCompletionTokensHelp"),
    },
    "llm.costAlertPct": {
      label: translation("Settings.llmCostAlertPctLabel"),
      help: translation("Settings.llmCostAlertPctHelp"),
    },
    "llm.alertEmail": {
      label: translation("Settings.llmAlertEmailLabel"),
      help: translation("Settings.llmAlertEmailHelp"),
    },
    "llm.model": {
      label: translation("Settings.llmModelLabel"),
      help: translation("Settings.llmModelHelp"),
    },
    "llm.baseUrl": {
      label: translation("Settings.llmBaseUrlLabel"),
      help: translation("Settings.llmBaseUrlHelp"),
    },
    "llm.temperature": {
      label: translation("Settings.llmTemperatureLabel"),
      help: translation("Settings.llmTemperatureHelp"),
    },
    "llm.timeoutMs": {
      label: translation("Settings.llmTimeoutMsLabel"),
      help: translation("Settings.llmTimeoutMsHelp"),
    },
    "llm.responseFormat": {
      label: translation("Settings.llmResponseFormatLabel"),
      help: translation("Settings.llmResponseFormatHelp"),
    },
    "llm.authScheme": {
      label: translation("Settings.llmAuthSchemeLabel"),
      help: translation("Settings.llmAuthSchemeHelp"),
    },
    "email.fromAddress": {
      label: translation("Settings.emailFromAddressLabel"),
      help: translation("Settings.emailFromAddressHelp"),
    },
    "legal.smokeRoutesEnabled": {
      label: translation("Settings.legalSmokeRoutesEnabledLabel"),
      help: translation("Settings.legalSmokeRoutesEnabledHelp"),
    },
  };
}
