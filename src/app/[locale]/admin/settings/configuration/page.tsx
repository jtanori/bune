import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { getCurrentUser } from "@/modules/auth/service";
import { can } from "@/modules/auth/permissions";
import {
  ADMIN_SETTINGS,
  HERO_PRODUCT_KEY,
  adminSettingsByTier,
  type AdminSettingDefinition,
} from "@/modules/settings/registry";
import { getResolvedSettings } from "@/modules/settings/service";
import { SettingsForm } from "@/components/settings/settings-form";
import { buildSettingCopyMap } from "@/modules/settings/copy";
import { AdminTemplate } from "@/components/surfaces/admin/admin-template";
import { AdminFormSection } from "@/components/surfaces/admin/admin-form-section";
import { AdminTabNav } from "@/components/surfaces/admin/admin-tab-nav";
import { Alert } from "@/components/ui/alert";
import { AdminFilterBar } from "@/components/surfaces/admin/admin-filter-bar";
import { findHeroChoice, listHeroChoices } from "@/modules/catalog/featured";
import { pageNumber, paginationFooter } from "../../_pagination";

export const dynamic = "force-dynamic";

interface ConfigurationPageProps {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ tier?: string; heroSearch?: string; heroPage?: string }>;
}

const TIERS = ["business", "operations", "developer"] as const;
/** Static map so every label is a literal the i18n scanner can see. */
const TIER_LABEL_KEY = {
  business: "tierBusiness",
  operations: "tierOperations",
  developer: "tierDeveloper",
} as const;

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
  const resolved = await getResolvedSettings({ fresh: true });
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
      sourceLabel:
        entry?.source === "stored"
          ? t("sourceAdmin")
          : entry?.source === "env"
            ? t("sourceEnv")
            : t("sourceDefault"),
      invalid: entry?.invalid ?? false,
      options: definition.options,
      unit: definition.unit,
      safeDefaultOff: definition.safeDefaultOff ?? false,
    };
  };

  const labels = {
    save: t("save"),
    saved: t("saved"),
    pending: t("pending"),
    invalid: t("invalid"),
    inherited: t("inherited"),
    explain: t("explainPrefix"),
    conflict: t("conflict"),
    unavailable: t("unavailable"),
    refreshFailed: t("refreshFailed"),
  };

  // Keep this independent of the tier save. Searching (or a stale product) must
  // not change any other setting, and a budget save must not overwrite a pin.
  const hero = settings.find(({ key }) => key === HERO_PRODUCT_KEY);
  let heroEditor = null;
  if (hero) {
    const field = describe(hero);
    const selected = String(field.value);
    const term = typeof query.heroSearch === "string" ? query.heroSearch.trim().slice(0, 255) : "";
    const page = pageNumber(query.heroPage);
    const { choices, hasNext } = await listHeroChoices(term, page);
    const visible = choices.some(({ id }) => id === selected);
    const pin = selected !== "auto" && !visible ? await findHeroChoice(selected) : undefined;
    const stale = selected !== "auto" && !visible && !pin;
    const options = [
      { value: "auto", label: t("heroAutomatic") },
      ...(stale ? [{ value: selected, label: t("heroUnavailable"), disabled: true }] : []),
      ...(pin ? [pin, ...choices] : choices).map(({ id, title, slug }) => ({
        value: id,
        label: `${title} · ${slug}`,
      })),
    ];
    const path = `/${locale}/admin/settings/configuration`;
    heroEditor = (
      <section
        aria-label={field.label}
        className="grid min-w-0 grid-cols-1 gap-3 border-b border-border-subtle pb-6"
      >
        <AdminFilterBar
          controls={[
            { kind: "search", name: "heroSearch", label: t("heroSearch"), defaultValue: term },
          ]}
          submitLabel={t("search")}
          resetLabel={t("resetSearch")}
          resetHref={term || page > 1 ? path : undefined}
        />
        {choices.length === 0 && (
          <p role="status" className="text-sm text-fg-muted">
            {t("heroEmpty")}
          </p>
        )}
        {(hasNext || page > 1) &&
          (await paginationFooter(
            locale,
            path,
            { heroSearch: term },
            page,
            hasNext,
            "heroPage",
            field.label,
          ))}
        {stale && <Alert tone="warning">{t("heroUnavailable")}</Alert>}
        <SettingsForm
          key={`${page}:${term}`}
          formId="hero"
          settings={[{ ...field, productChoices: options }]}
          labels={{ ...labels, save: t("heroSave"), invalid: t("heroInvalid") }}
        />
      </section>
    );
  }

  return (
    <AdminTemplate
      title={t("title")}
      description={t("intro")}
      toolbar={
        <AdminTabNav
          label={t("tierNav")}
          items={TIERS.map((value) => ({
            id: value,
            label: t(TIER_LABEL_KEY[value]),
            href: `?tier=${value}`,
            current: value === tier,
            testId: `config-tier-${value}`,
          }))}
        />
      }
    >
      {tier === "developer" && (
        <span className="block" data-testid="config-developer-warning">
          <Alert tone="warning" live="off">
            {t("developerWarning")}
          </Alert>
        </span>
      )}

      {heroEditor}
      <SettingsForm
        settings={settings.filter(({ key }) => key !== HERO_PRODUCT_KEY).map(describe)}
        labels={labels}
      />

      <AdminFormSection title={t("whereSettingsLive")} description={t("whereSettingsLiveDetail")}>
        <dl className="grid gap-3 text-sm sm:grid-cols-3">
          <div>
            <dt className="font-semibold text-fg-default">{t("secretTitle")}</dt>
            <dd className="text-fg-muted">{t("secretDetail")}</dd>
          </div>
          <div>
            <dt className="font-semibold text-fg-default">{t("configVarTitle")}</dt>
            <dd className="text-fg-muted">{t("configVarDetail")}</dd>
          </div>
          <div>
            <dt className="font-semibold text-fg-default">{t("adminSettingTitle")}</dt>
            <dd className="text-fg-muted">{t("adminSettingDetail")}</dd>
          </div>
        </dl>
        <p className="text-xs text-fg-muted">{t("auditNote", { count: ADMIN_SETTINGS.length })}</p>
      </AdminFormSection>
    </AdminTemplate>
  );
}
