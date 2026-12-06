import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { getCurrentUser } from "@/modules/auth/service";
import { can } from "@/modules/auth/permissions";
import { aiDeliverablesService } from "@/modules/ai-deliverables/service";
import { resolveModulePolicy } from "@/modules/settings/policy";

export const dynamic = "force-dynamic";

interface AdminLlmCostsPageProps {
  params: Promise<{ locale: string }>;
}

function formatUsd(value: number): string {
  return `$${value.toFixed(value < 1 ? 4 : 2)}`;
}

function formatTokens(value: number): string {
  return value.toLocaleString("en-US");
}

/**
 * LLM spending view (ISS-157): today/7d/30d tokens and cost, the daily budget
 * bar, the alert threshold and the top spenders. Read-only; requires
 * `jobs:manage` (the same capability that governs the deliverable queue).
 */
export default async function AdminLlmCostsPage({ params }: AdminLlmCostsPageProps) {
  const { locale } = await params;

  const actor = await getCurrentUser();
  if (!actor || !can(actor.role, "jobs:manage")) {
    redirect(`/${locale}/admin`);
  }

  const t = await getTranslations({ locale, namespace: "Admin" });
  const spend = await aiDeliverablesService.getLlmSpendSummary();
  const { budget } = spend;
  // ISS-182: the module switch is an admin setting now, so this page must say
  // whether the product is actually on sale rather than implying it always is.
  const policy = await resolveModulePolicy();

  const budgetLabel =
    budget.dailyTokenBudget === null
      ? t("llmBudgetUncapped")
      : `${formatTokens(spend.today.tokens)} / ${formatTokens(budget.dailyTokenBudget)}`;

  return (
    <div className="space-y-6" data-testid="admin-llm-costs">
      <div>
        <h1 className="text-2xl font-extrabold text-slate-900">{t("llmCosts")}</h1>
        <p className="mt-1 text-xs text-slate-500">{t("llmCostsSubtitle")}</p>
        <p
          className={`mt-3 inline-flex rounded-full px-3 py-1 text-xs font-semibold ${
            policy.enabled ? "bg-emerald-100 text-emerald-800" : "bg-zinc-100 text-zinc-700"
          }`}
          data-testid="llm-module-status"
          data-enabled={policy.enabled}
          data-reason={policy.reason}
        >
          {policy.enabled
            ? t("llmModuleOn")
            : policy.reason === "missing_provider_key"
              ? t("llmModuleOffMissingKey")
              : t("llmModuleOff")}
        </p>
      </div>

      {/* Spend windows */}
      <section className="grid grid-cols-1 gap-3 sm:grid-cols-3" data-testid="llm-spend-windows">
        {(
          [
            { key: "today", label: t("llmToday"), window: spend.today },
            { key: "7d", label: t("llmLast7Days"), window: spend.last7Days },
            { key: "30d", label: t("llmLast30Days"), window: spend.last30Days },
          ] as const
        ).map((entry) => (
          <div key={entry.key} className="rounded-xl border border-zinc-200 bg-white p-4 shadow-sm">
            <p className="text-[10px] font-bold uppercase text-zinc-500">{entry.label}</p>
            <p className="mt-1 text-2xl font-extrabold text-zinc-900">
              {formatUsd(entry.window.costUsd)}
            </p>
            <p className="mt-1 text-xs text-zinc-600">
              {formatTokens(entry.window.tokens)} {t("llmTokens")} · {entry.window.generations}{" "}
              {t("llmGenerations")}
            </p>
          </div>
        ))}
      </section>

      {/* Daily budget bar */}
      <section className="rounded-xl border border-zinc-200 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-bold uppercase text-slate-500">{t("llmDailyBudget")}</h2>
          <p className="font-mono text-xs text-zinc-700">{budgetLabel}</p>
        </div>
        {/*
          The meter must stay visible when there is no daily cap (or zero usage):
          an empty, borderless track is indistinguishable from a rendering
          failure and can collapse to zero height in a flex/block parent.
        */}
        <div
          className="mt-3 h-3 w-full rounded-full border border-zinc-300 bg-zinc-200"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={spend.dailyUsagePercent ?? 0}
          aria-label={t("llmDailyBudget")}
          data-testid="llm-budget-bar"
        >
          <div
            className={`h-full rounded-full ${spend.alertDue ? "bg-red-500" : "bg-emerald-500"}`}
            style={{
              width: `${spend.dailyUsagePercent ?? 0}%`,
              minWidth: spend.today.tokens > 0 ? "4px" : undefined,
            }}
          />
        </div>
        <p className="mt-2 text-xs text-zinc-500">
          {budget.dailyTokenBudget === null
            ? t("llmBudgetUncappedHint")
            : t("llmAlertHint", { pct: budget.costAlertPct })}
        </p>
        {spend.alertDue && (
          <p className="mt-2 text-xs font-semibold text-red-700" data-testid="llm-alert-active">
            {t("llmAlertActive")}
          </p>
        )}
        <dl className="mt-4 grid grid-cols-2 gap-3 text-xs sm:grid-cols-4">
          <div>
            <dt className="font-bold uppercase text-zinc-500">{t("llmMaxPerOrder")}</dt>
            <dd className="font-mono text-zinc-900">{formatTokens(budget.maxTokensPerOrder)}</dd>
          </div>
          <div>
            <dt className="font-bold uppercase text-zinc-500">{t("llmMaxCompletion")}</dt>
            <dd className="font-mono text-zinc-900">{formatTokens(budget.maxCompletionTokens)}</dd>
          </div>
          <div>
            <dt className="font-bold uppercase text-zinc-500">{t("llmAlertPct")}</dt>
            <dd className="font-mono text-zinc-900">{budget.costAlertPct}%</dd>
          </div>
          <div>
            <dt className="font-bold uppercase text-zinc-500">{t("llmFallbackLabel")}</dt>
            <dd className="font-mono text-zinc-900">{t("llmFallbackHint")}</dd>
          </div>
        </dl>
      </section>

      {/* Top spenders */}
      <section className="overflow-x-auto rounded-xl border border-zinc-200 bg-white shadow-sm">
        <h2 className="border-b border-zinc-100 px-5 py-3 text-sm font-bold uppercase text-slate-500">
          {t("llmTopSpenders")}
        </h2>
        {spend.topSpenders.length === 0 ? (
          <p className="px-5 py-6 text-sm text-slate-500">{t("llmNoSpendYet")}</p>
        ) : (
          <table className="min-w-full divide-y divide-zinc-200 text-sm">
            <thead className="bg-zinc-50 text-left text-xs font-bold uppercase text-zinc-500">
              <tr>
                <th className="px-5 py-2">{t("llmAccount")}</th>
                <th className="px-5 py-2">{t("llmTokens")}</th>
                <th className="px-5 py-2">{t("llmCost")}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100">
              {spend.topSpenders.map((row, index) => (
                <tr key={`${row.userId ?? "guest"}-${index}`}>
                  <td className="px-5 py-2 font-mono text-xs text-zinc-800">
                    {row.userId ?? t("llmGuest")}
                  </td>
                  <td className="px-5 py-2 font-mono text-xs">{formatTokens(row.tokens)}</td>
                  <td className="px-5 py-2 font-mono text-xs">{formatUsd(row.costUsd)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}
