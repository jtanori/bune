import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { buildPageMetadata } from "@/modules/seo/metadata";
import { getPlatformStatus } from "@/modules/status/service";
import { brandConfig } from "@/config/brand";
import { Alert } from "@/components/ui/alert";
import { Badge, type BadgeTone } from "@/components/ui/badge";
import type { ComponentState, PlatformStatus } from "@/modules/status/health";

export const dynamic = "force-dynamic";

interface StatusPageProps {
  params: Promise<{ locale: string }>;
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "Status" });
  return buildPageMetadata({
    locale,
    path: "/status",
    title: t("title"),
    description: t("subtitle"),
  });
}

/**
 * Public status page (ISS-164).
 *
 * A small, deliberately boring page: four fixed rows and one verdict, in the
 * order the probe reports them. `force-dynamic` because a cached status page is
 * worse than none — it would confidently show "all systems operational" from
 * before the incident.
 *
 * It does **not** announce an incident. Deciding that a blip is a SEV-1 is an
 * operator judgement and lives in the runbook
 * (`docs/operations/OPERATIONS.md`). This page exists so a support agent can
 * answer "is it just me?" without reading a dashboard, and so the runbook's
 * "post a status page update" step has somewhere to point.
 */
export default async function StatusPage({ params }: StatusPageProps) {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "Status" });
  const status = await getPlatformStatus();

  const stateLabels: Record<ComponentState, string> = {
    operational: t("operational"),
    degraded: t("degraded"),
    outage: t("outage"),
    not_configured: t("notConfigured"),
  };

  // `not_configured` is neutral, not green: an absent optional integration must
  // not read as a passing check it never performed.
  const stateTones: Record<ComponentState, BadgeTone> = {
    operational: "success",
    degraded: "warning",
    outage: "danger",
    not_configured: "neutral",
  };

  const componentLabels: Record<PlatformStatus["components"][number]["name"], string> = {
    application: t("application"),
    database: t("database"),
    email: t("email"),
    storage: t("storage"),
  };

  const overallCopy: Record<PlatformStatus["overall"], string> = {
    ok: t("overallOk"),
    degraded: t("overallDegraded"),
    outage: t("overallOutage"),
  };

  const overallTone: Record<PlatformStatus["overall"], "success" | "warning" | "danger"> = {
    ok: "success",
    degraded: "warning",
    outage: "danger",
  };

  const contactEmail = process.env.CONTACT_EMAIL || brandConfig.email;
  const checkedAt = new Date(status.checkedAt).toISOString().replace("T", " ").slice(0, 19);

  return (
    <section className="mx-auto w-full max-w-prose px-page-x py-page-y">
      <header>
        <h1 className="font-display text-3xl font-semibold tracking-heading text-fg-default">
          {t("title")}
        </h1>
        <p className="mt-stack text-sm leading-relaxed text-fg-muted">{t("subtitle")}</p>
      </header>

      <div data-testid="status-overall" data-state={status.overall} className="mt-stack">
        <Alert
          tone={overallTone[status.overall]}
          // Present on load, so it must not be re-announced as a live update.
          live="off"
          title={overallCopy[status.overall]}
        >
          {status.overall === "ok" ? null : <p>{t("outageHelp", { email: contactEmail })}</p>}
        </Alert>
      </div>

      <h2 className="mt-stack font-display text-xl font-semibold text-fg-default">
        {t("components")}
      </h2>
      <ul
        data-testid="status-components"
        className="mt-stack divide-y divide-border-subtle rounded-card border border-border-subtle bg-surface-card"
      >
        {status.components.map((component) => (
          <li
            key={component.name}
            data-testid={`status-component-${component.name}`}
            data-state={component.state}
            className="flex flex-col gap-1 p-card sm:flex-row sm:items-center sm:justify-between"
          >
            <div>
              <p className="text-sm font-medium text-fg-default">
                {componentLabels[component.name]}
              </p>
              <p className="mt-1 text-xs text-fg-subtle">{component.detail}</p>
            </div>
            <Badge tone={stateTones[component.state]} size="md">
              {stateLabels[component.state]}
            </Badge>
          </li>
        ))}
      </ul>

      <p className="mt-stack text-xs text-fg-muted">{t("checkedAt", { time: checkedAt })}</p>
    </section>
  );
}
