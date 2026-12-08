import React from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { getCurrentUser } from "@/modules/auth/service";
import { can } from "@/modules/auth/permissions";
import { LEGAL_DISCLAIMER } from "@/config/legal-disclaimer";
import { readSetupState } from "@/modules/setup/wizard";
import {
  acceptDisclaimerAction,
  goLiveAction,
  reviewConfigurationAction,
  reviewEditorsAction,
} from "@/app/actions/setup";

export const metadata = {
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

/**
 * First-run setup wizard (ISS-131).
 *
 * Four steps, resumable, and none of them can fail closed on legal content.
 * The page shows what is still missing at the point of going live and then lets
 * the operator decide — see src/modules/setup/wizard.ts for why enforcement was
 * rejected.
 */
export default async function SetupPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ step?: string }>;
}) {
  const { locale } = await params;
  const { step } = await searchParams;
  const user = await getCurrentUser();
  if (!user || !can(user.role, "legal:manage")) notFound();

  const t = await getTranslations({ locale, namespace: "Setup" });
  const state = await readSetupState();

  return (
    <div className="mx-auto max-w-3xl space-y-8" data-testid="setup-wizard">
      <header className="space-y-2">
        <h1 className="text-2xl font-extrabold text-fg-default">{t("title")}</h1>
        <p className="text-sm text-fg-muted">{t("intro")}</p>
        {state.complete && (
          <p className="text-sm font-medium text-status-success-fg" data-testid="setup-complete">
            {t("complete")}
          </p>
        )}
      </header>

      <ol className="space-y-4">
        {state.steps.map((stepState, index) => (
          <li
            key={stepState.id}
            data-testid={`setup-step-${stepState.id}`}
            data-complete={stepState.complete}
            className={`rounded-xl border p-5 ${
              stepState.complete
                ? "border-status-success-border bg-status-success-bg"
                : "border-border-subtle bg-surface-card"
            }`}
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 className="font-bold text-fg-default">
                  {index + 1}. {stepState.title}
                </h2>
                <p className="mt-1 text-sm text-fg-muted">{stepState.detail}</p>
              </div>
              <span
                className={`shrink-0 rounded-full px-2 py-1 text-xs font-semibold ${
                  stepState.complete
                    ? "bg-status-success-bg text-status-success-fg"
                    : "bg-surface-muted text-fg-muted"
                }`}
              >
                {stepState.complete ? t("done") : t("pending")}
              </span>
            </div>

            {/* Step 1 is owned by the existing owner-setup flow; linking rather
                than reimplementing keeps the token/allowlist/zero-owner lock in
                exactly one place. */}
            {stepState.id === "ownership" && !stepState.complete && (
              <Link
                href={`/${locale}/owner-setup`}
                className="mt-4 inline-flex rounded-md bg-brand-primary px-4 py-2 text-sm font-medium text-fg-on-brand"
                data-testid="setup-claim-owner"
              >
                {t("claimOwner")}
              </Link>
            )}

            {stepState.id === "disclaimer" && !stepState.complete && (
              <div className="mt-4 space-y-4">
                <div className="rounded-lg border border-status-warning-border bg-status-warning-bg p-4">
                  <h3 className="font-semibold text-status-warning-fg">{LEGAL_DISCLAIMER.title}</h3>
                  <ul className="mt-2 list-disc space-y-2 pl-5 text-sm text-status-warning-fg">
                    {LEGAL_DISCLAIMER.points.map((point) => (
                      <li key={point}>{point}</li>
                    ))}
                  </ul>
                  <p className="mt-3 text-xs font-mono text-status-warning-fg">
                    {t("disclaimerVersion")}: {LEGAL_DISCLAIMER.version}
                  </p>
                </div>
                <form action={acceptDisclaimerAction}>
                  <input type="hidden" name="locale" value={locale} />
                  <Button type="submit" data-testid="setup-accept-disclaimer">
                    {t("acceptDisclaimer")}
                  </Button>
                </form>
              </div>
            )}

            {stepState.id === "legal" && (
              <div className="mt-4 flex flex-wrap gap-2">
                <Link
                  href={`/${locale}/admin/settings/legal`}
                  className="rounded-md border border-border-default px-4 py-2 text-sm font-medium text-fg-default"
                  data-testid="setup-open-legal"
                >
                  {t("openLegalEditors")}
                </Link>
                {!stepState.complete && (
                  <form action={reviewEditorsAction}>
                    <input type="hidden" name="locale" value={locale} />
                    <Button type="submit" data-testid="setup-review-done">
                      {t("markReviewed")}
                    </Button>
                  </form>
                )}
              </div>
            )}

            {stepState.id === "configuration" && (
              <div className="mt-4 space-y-4" data-testid="setup-configuration">
                <p className="text-sm text-fg-default">{state.configuration.detail}</p>
                <p className="text-sm text-fg-default">{t("configurationSeeding")}</p>
                {state.configuration.generatedDeliverablesEnabled ? (
                  <p
                    className="rounded-lg border border-status-success-border bg-status-success-bg p-3 text-sm text-status-success-fg"
                    data-testid="setup-generated-enabled"
                  >
                    {t("configurationDeliverablesOn")}
                  </p>
                ) : (
                  <p
                    className="rounded-lg border border-border-subtle bg-surface-muted p-3 text-sm text-fg-default"
                    data-testid="setup-generated-off"
                  >
                    {t("configurationDeliverablesOff")}
                  </p>
                )}
                <div className="flex flex-wrap gap-2">
                  <Link
                    href={`/${locale}/admin/settings/configuration`}
                    className="rounded-md border border-border-default px-4 py-2 text-sm font-medium text-fg-default"
                    data-testid="setup-open-configuration"
                  >
                    {t("openConfiguration")}
                  </Link>
                  {!stepState.complete && (
                    <form action={reviewConfigurationAction}>
                      <input type="hidden" name="locale" value={locale} />
                      <Button type="submit" data-testid="setup-configuration-reviewed">
                        {t("markConfigurationReviewed")}
                      </Button>
                    </form>
                  )}
                </div>
              </div>
            )}

            {stepState.id === "live" && !stepState.complete && (
              <div className="mt-4 space-y-4" data-testid="setup-golive">
                <p className="text-sm text-fg-default">{t("liveMeans")}</p>
                {state.warnings.length > 0 ? (
                  <>
                    <p className="text-sm font-medium text-status-warning-fg">
                      {t("warningsHeading")}
                    </p>
                    <ul
                      className="list-disc space-y-1 pl-5 text-sm text-status-warning-fg"
                      data-testid="setup-warnings"
                    >
                      {state.warnings.map((warning) => (
                        <li key={warning}>{warning}</li>
                      ))}
                    </ul>
                    <p className="text-sm text-fg-muted">{t("goLiveAnyway")}</p>
                  </>
                ) : (
                  <p className="text-sm text-status-success-fg">{t("noWarnings")}</p>
                )}
                <form action={goLiveAction}>
                  <input type="hidden" name="locale" value={locale} />
                  <Button type="submit" data-testid="setup-go-live">
                    {t("goLive")}
                  </Button>
                </form>
              </div>
            )}
          </li>
        ))}
      </ol>

      {step === "done" && (
        <p className="rounded-lg border border-status-success-border bg-status-success-bg p-4 text-sm text-status-success-fg">
          {t("liveNow")}
        </p>
      )}
    </div>
  );
}
