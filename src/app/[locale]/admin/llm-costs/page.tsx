import { Suspense } from "react";
import AdminLoading from "../_list-loading";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { getCurrentUser } from "@/modules/auth/service";
import { can } from "@/modules/auth/permissions";
import { aiDeliverablesService } from "@/modules/ai-deliverables/service";
import { resolveModulePolicy } from "@/modules/settings/policy";
import { cn } from "@/lib/cn";
import { AdminTemplate } from "@/components/surfaces/admin/admin-template";
import { AdminFormSection } from "@/components/surfaces/admin/admin-form-section";
import { AdminDataTable } from "@/components/surfaces/admin/admin-data-table";
import { AdminStatCard, AdminStatGrid } from "@/components/surfaces/admin/admin-stat-card";
import { AdminStatusBadge } from "@/components/surfaces/admin/admin-status-badge";
import { TableCell, TableRow } from "@/components/ui/table";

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
async function LlmCostsContent({ params }: AdminLlmCostsPageProps) {
  const { locale } = await params;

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

  const moduleLabel = policy.enabled
    ? t("llmModuleOn")
    : policy.reason === "missing_provider_key"
      ? t("llmModuleOffMissingKey")
      : t("llmModuleOff");

  return (
    <AdminTemplate
      title={t("llmCosts")}
      description={t("llmCostsSubtitle")}
      data-testid="admin-llm-costs"
      actions={
        <span
          data-testid="llm-module-status"
          data-enabled={policy.enabled}
          data-reason={policy.reason}
        >
          <AdminStatusBadge
            status={policy.enabled ? "active" : "inactive"}
            tone={policy.enabled ? "success" : "neutral"}
            label={moduleLabel}
            size="md"
          />
        </span>
      }
    >
      {/* Spend windows */}
      <AdminStatGrid className="sm:grid-cols-3" data-testid="llm-spend-windows">
        {(
          [
            { key: "today", label: t("llmToday"), window: spend.today },
            { key: "7d", label: t("llmLast7Days"), window: spend.last7Days },
            { key: "30d", label: t("llmLast30Days"), window: spend.last30Days },
          ] as const
        ).map((entry) => (
          <AdminStatCard
            key={entry.key}
            label={entry.label}
            value={formatUsd(entry.window.costUsd)}
            hint={`${formatTokens(entry.window.tokens)} ${t("llmTokens")} · ${entry.window.generations} ${t("llmGenerations")}`}
          />
        ))}
      </AdminStatGrid>

      {/* Daily budget bar */}
      <AdminFormSection
        title={t("llmDailyBudget")}
        actions={<p className="font-mono text-xs text-fg-muted">{budgetLabel}</p>}
      >
        {/* The meter must stay visible when there is no daily cap (or zero
            usage): an empty, borderless track is indistinguishable from a
            rendering failure and can collapse to zero height in a flex/block
            parent. The width is dynamic geometry, not a themeable value. */}
        <div
          className="h-3 w-full rounded-pill border-control border-border-default bg-surface-sunken"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={spend.dailyUsagePercent ?? 0}
          aria-label={t("llmDailyBudget")}
          data-testid="llm-budget-bar"
        >
          <div
            className={cn(
              "h-full rounded-pill",
              spend.alertDue ? "bg-status-error" : "bg-status-success",
            )}
            style={{
              width: `${spend.dailyUsagePercent ?? 0}%`,
              minWidth: spend.today.tokens > 0 ? "4px" : undefined,
            }}
          />
        </div>
        <p className="text-xs text-fg-muted">
          {budget.dailyTokenBudget === null
            ? t("llmBudgetUncappedHint")
            : t("llmAlertHint", { pct: budget.costAlertPct })}
        </p>
        {spend.alertDue && (
          <p className="text-xs font-semibold text-status-error" data-testid="llm-alert-active">
            {t("llmAlertActive")}
          </p>
        )}
        <dl className="grid grid-cols-2 gap-3 text-xs sm:grid-cols-4">
          {[
            { label: t("llmMaxPerOrder"), value: formatTokens(budget.maxTokensPerOrder) },
            { label: t("llmMaxCompletion"), value: formatTokens(budget.maxCompletionTokens) },
            { label: t("llmAlertPct"), value: `${budget.costAlertPct}%` },
            { label: t("llmFallbackLabel"), value: t("llmFallbackHint") },
          ].map((row) => (
            <div key={row.label}>
              <dt className="font-semibold uppercase text-fg-muted">{row.label}</dt>
              <dd className="font-mono text-fg-default">{row.value}</dd>
            </div>
          ))}
        </dl>
      </AdminFormSection>

      {/* Top spenders */}
      <AdminFormSection title={t("llmTopSpenders")}>
        <AdminDataTable
          caption={t("llmTopSpenders")}
          columns={[
            { id: "account", header: t("llmAccount") },
            { id: "tokens", header: t("llmTokens"), align: "end" },
            { id: "cost", header: t("llmCost"), align: "end" },
          ]}
          rows={spend.topSpenders}
          rowKey={(row) => `${row.userId ?? "guest"}-${row.email ?? ""}-${row.tokens}`}
          emptyTitle={t("llmNoSpendYet")}
          renderRow={(row) => (
            <TableRow>
              <TableCell className="font-mono text-xs text-fg-default">
                {row.userId ?? t("llmGuest")}
              </TableCell>
              <TableCell className="text-end font-mono text-xs">
                {formatTokens(row.tokens)}
              </TableCell>
              <TableCell className="text-end font-mono text-xs">{formatUsd(row.costUsd)}</TableCell>
            </TableRow>
          )}
        />
      </AdminFormSection>
    </AdminTemplate>
  );
}

export default async function AdminLlmCostsPage(props: AdminLlmCostsPageProps) {
  const { locale } = await props.params;
  const actor = await getCurrentUser();
  if (!actor || !can(actor.role, "jobs:manage")) redirect(`/${locale}/admin`);
  return (
    <Suspense fallback={<AdminLoading />}>
      <LlmCostsContent {...props} />
    </Suspense>
  );
}
