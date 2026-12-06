import Link from "next/link";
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
        <h1 className="text-2xl font-extrabold text-zinc-900">{t("title")}</h1>
        <p className="text-sm text-zinc-600">{t("intro")}</p>
        {state.complete && (
          <p className="text-sm font-medium text-emerald-700" data-testid="setup-complete">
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
              stepState.complete ? "border-emerald-200 bg-emerald-50/40" : "border-zinc-200 bg-white"
            }`}
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 className="font-bold text-zinc-900">
                  {index + 1}. {stepState.title}
                </h2>
                <p className="mt-1 text-sm text-zinc-600">{stepState.detail}</p>
              </div>
              <span
                className={`shrink-0 rounded-full px-2 py-1 text-xs font-semibold ${
                  stepState.complete
                    ? "bg-emerald-100 text-emerald-800"
                    : "bg-zinc-100 text-zinc-600"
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
                className="mt-4 inline-flex rounded-md bg-zinc-900 px-4 py-2 text-sm font-medium text-white"
                data-testid="setup-claim-owner"
              >
                {t("claimOwner")}
              </Link>
            )}

            {stepState.id === "disclaimer" && !stepState.complete && (
              <div className="mt-4 space-y-4">
                <div className="rounded-lg border border-amber-200 bg-amber-50 p-4">
                  <h3 className="font-semibold text-amber-900">{LEGAL_DISCLAIMER.title}</h3>
                  <ul className="mt-2 list-disc space-y-2 pl-5 text-sm text-amber-900">
                    {LEGAL_DISCLAIMER.points.map((point) => (
                      <li key={point}>{point}</li>
                    ))}
                  </ul>
                  <p className="mt-3 text-xs font-mono text-amber-800">
                    {t("disclaimerVersion")}: {LEGAL_DISCLAIMER.version}
                  </p>
                </div>
                <form action={acceptDisclaimerAction}>
                  <input type="hidden" name="locale" value={locale} />
                  <button
                    type="submit"
                    className="rounded-md bg-zinc-900 px-4 py-2 text-sm font-medium text-white"
                    data-testid="setup-accept-disclaimer"
                  >
                    {t("acceptDisclaimer")}
                  </button>
                </form>
              </div>
            )}

            {stepState.id === "legal" && (
              <div className="mt-4 flex flex-wrap gap-2">
                <Link
                  href={`/${locale}/admin/settings/legal`}
                  className="rounded-md border border-zinc-300 px-4 py-2 text-sm font-medium text-zinc-800"
                  data-testid="setup-open-legal"
                >
                  {t("openLegalEditors")}
                </Link>
                {!stepState.complete && (
                  <form action={reviewEditorsAction}>
                    <input type="hidden" name="locale" value={locale} />
                    <button
                      type="submit"
                      className="rounded-md bg-zinc-900 px-4 py-2 text-sm font-medium text-white"
                      data-testid="setup-review-done"
                    >
                      {t("markReviewed")}
                    </button>
                  </form>
                )}
              </div>
            )}

            {stepState.id === "configuration" && (
              <div className="mt-4 space-y-4" data-testid="setup-configuration">
                <p className="text-sm text-zinc-700">{state.configuration.detail}</p>
                <p className="text-sm text-zinc-700">{t("configurationSeeding")}</p>
                {state.configuration.generatedDeliverablesEnabled ? (
                  <p
                    className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900"
                    data-testid="setup-generated-enabled"
                  >
                    {t("configurationDeliverablesOn")}
                  </p>
                ) : (
                  <p
                    className="rounded-lg border border-zinc-200 bg-zinc-50 p-3 text-sm text-zinc-700"
                    data-testid="setup-generated-off"
                  >
                    {t("configurationDeliverablesOff")}
                  </p>
                )}
                <div className="flex flex-wrap gap-2">
                  <Link
                    href={`/${locale}/admin/settings/configuration`}
                    className="rounded-md border border-zinc-300 px-4 py-2 text-sm font-medium text-zinc-800"
                    data-testid="setup-open-configuration"
                  >
                    {t("openConfiguration")}
                  </Link>
                  {!stepState.complete && (
                    <form action={reviewConfigurationAction}>
                      <input type="hidden" name="locale" value={locale} />
                      <button
                        type="submit"
                        className="rounded-md bg-zinc-900 px-4 py-2 text-sm font-medium text-white"
                        data-testid="setup-configuration-reviewed"
                      >
                        {t("markConfigurationReviewed")}
                      </button>
                    </form>
                  )}
                </div>
              </div>
            )}

            {stepState.id === "live" && !stepState.complete && (
              <div className="mt-4 space-y-4" data-testid="setup-golive">
                <p className="text-sm text-zinc-700">{t("liveMeans")}</p>
                {state.warnings.length > 0 ? (
                  <>
                    <p className="text-sm font-medium text-amber-800">{t("warningsHeading")}</p>
                    <ul
                      className="list-disc space-y-1 pl-5 text-sm text-amber-800"
                      data-testid="setup-warnings"
                    >
                      {state.warnings.map((warning) => (
                        <li key={warning}>{warning}</li>
                      ))}
                    </ul>
                    <p className="text-sm text-zinc-600">{t("goLiveAnyway")}</p>
                  </>
                ) : (
                  <p className="text-sm text-emerald-700">{t("noWarnings")}</p>
                )}
                <form action={goLiveAction}>
                  <input type="hidden" name="locale" value={locale} />
                  <button
                    type="submit"
                    className="rounded-md bg-emerald-700 px-4 py-2 text-sm font-semibold text-white"
                    data-testid="setup-go-live"
                  >
                    {t("goLive")}
                  </button>
                </form>
              </div>
            )}
          </li>
        ))}
      </ol>

      {step === "done" && (
        <p className="rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900">
          {t("liveNow")}
        </p>
      )}
    </div>
  );
}
