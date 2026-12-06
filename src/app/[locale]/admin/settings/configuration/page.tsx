import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { getCurrentUser } from "@/modules/auth/service";
import { can } from "@/modules/auth/permissions";
import {
  ADMIN_SETTINGS,
  adminSettingsByTier,
  type AdminSettingDefinition,
} from "@/modules/settings/registry";
import { getResolvedSettings } from "@/modules/settings/service";
import { SettingsForm } from "@/components/settings/settings-form";
import { buildSettingCopyMap } from "@/modules/settings/copy";

export const dynamic = "force-dynamic";

interface ConfigurationPageProps {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ tier?: string }>;
}

const TIERS = ["business", "operations", "developer"] as const;
/** Static map so every label is a literal the i18n scanner can see. */
const TIER_LABEL_KEY = {
  business: "tierBusiness",
  operations: "tierOperations",
  developer: "tierDeveloper",
} as const;

function sourceLabel(source: "stored" | "env" | "fallback"): string {
  return source === "stored" ? "set in admin" : source === "env" ? "env default" : "built-in default";
}

/**
 * ISS-182: admin configuration.
 *
 * Values are resolved from the database, then the environment, then the
 * registry fallback, and every field says which of the three is in effect. That
 * provenance is the point: an operator needs to know whether the number on
 * screen is a policy they set here or a default someone left in Vercel.
 */
export default async function ConfigurationPage({ params, searchParams }: ConfigurationPageProps) {
  const actor = await getCurrentUser();
  if (!actor || !can(actor.role, "settings:manage")) notFound();

  const { locale } = await params;
  const query = await searchParams;
  const tier = TIERS.find((value) => value === query.tier) ?? "business";

  const t = await getTranslations({ locale, namespace: "Configuration" });
  // Labels and help text are translated: the registry stores copy *keys*, and
  // this map is the exhaustive literal lookup the i18n scanner can verify.
  // Root-scoped: copy keys in the registry are full catalog paths
  // (`Settings.<slug>Label`), so a namespace-scoped translator would look up
  // `Settings.Settings.<slug>Label` and miss every message.
  const tRoot = await getTranslations({ locale });
  const copyByKey = buildSettingCopyMap((key) => tRoot(key));
  const resolved = await getResolvedSettings();
  const settings: readonly AdminSettingDefinition[] = adminSettingsByTier(tier);

  const describe = (definition: AdminSettingDefinition) => {
    const entry = resolved.get(definition.key);
    const copy = copyByKey[definition.key];
    if (!copy) {
      // A renderable setting without copy is a programming error, not a reason
      // to print an empty label to an operator.
      throw new Error(`No copy for renderable setting '${definition.key}'`);
    }
    return {
      key: definition.key,
      label: copy.label,
      help: copy.help,
      value: entry?.value ?? definition.fallback,
      source: entry?.source ?? "fallback",
      sourceLabel: sourceLabel(entry?.source ?? "fallback"),
      invalid: entry?.invalid ?? false,
      options: definition.options,
      unit: definition.unit,
      safeDefaultOff: definition.safeDefaultOff ?? false,
    };
  };

  return (
    <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6 lg:px-8">
      <header>
        <h1 className="text-2xl font-extrabold tracking-tight text-zinc-900">{t("title")}</h1>
        <p className="mt-1 text-sm text-zinc-600">{t("intro")}</p>
      </header>

      <nav className="mt-6 flex flex-wrap gap-2" aria-label={t("tierNav")}>
        {TIERS.map((value) => (
          <a
            key={value}
            href={`?tier=${value}`}
            aria-current={value === tier ? "page" : undefined}
            data-testid={`config-tier-${value}`}
            className={`rounded-md px-3 py-1.5 text-sm font-medium ${
              value === tier
                ? "bg-zinc-900 text-white"
                : "border border-zinc-300 text-zinc-700 hover:bg-zinc-100"
            }`}
          >
            {t(TIER_LABEL_KEY[value])}
          </a>
        ))}
      </nav>

      {tier === "developer" && (
        <p
          className="mt-4 rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900"
          data-testid="config-developer-warning"
        >
          {t("developerWarning")}
        </p>
      )}

      <SettingsForm
        settings={settings.map(describe)}
        labels={{
          save: t("save"),
          saved: t("saved"),
          pending: t("pending"),
          invalid: t("invalid"),
          inherited: t("inherited"),
          explain: t("explainPrefix"),
        }}
      />

      <section className="mt-10 rounded-xl border border-zinc-200 bg-white p-5">
        <h2 className="font-bold text-zinc-900">{t("whereSettingsLive")}</h2>
        <p className="mt-1 text-sm text-zinc-600">{t("whereSettingsLiveDetail")}</p>
        <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-3">
          <div>
            <dt className="font-semibold text-zinc-900">{t("secretTitle")}</dt>
            <dd className="text-zinc-600">{t("secretDetail")}</dd>
          </div>
          <div>
            <dt className="font-semibold text-zinc-900">{t("configVarTitle")}</dt>
            <dd className="text-zinc-600">{t("configVarDetail")}</dd>
          </div>
          <div>
            <dt className="font-semibold text-zinc-900">{t("adminSettingTitle")}</dt>
            <dd className="text-zinc-600">{t("adminSettingDetail")}</dd>
          </div>
        </dl>
        <p className="mt-4 text-xs text-zinc-500">
          {t("auditNote", { count: ADMIN_SETTINGS.length })}
        </p>
      </section>
    </div>
  );
}
