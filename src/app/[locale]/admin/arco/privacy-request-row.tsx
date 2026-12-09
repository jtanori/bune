import Link from "next/link";
import { updatePrivacyRequestStatusAction } from "@/app/actions/privacy";
import {
  isActivePrivacyRequestStatus,
  PRIVACY_REQUEST_TRANSITIONS,
  type PrivacyRequestRow,
  type PrivacyRequestStatus,
} from "@/modules/privacy/requests";
import { AdminFormSection } from "@/components/surfaces/admin/admin-form-section";
import { AdminStatusBadge } from "@/components/surfaces/admin/admin-status-badge";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { NativeHiddenInput } from "@/components/ui/hidden-input";
import { Textarea } from "@/components/ui/textarea";
import {
  privacyChannelLabel,
  privacyStatusLabel,
  privacyTransitionLabel,
  privacyTypeLabel,
  type Translate,
} from "./privacy-labels";

export function PrivacyRequestRow({
  request,
  locale,
  now,
  t,
}: {
  request: PrivacyRequestRow;
  locale: string;
  now: Date;
  t: Translate;
}) {
  const status = request.status as PrivacyRequestStatus;
  const allowed = PRIVACY_REQUEST_TRANSITIONS[status];
  const overdue =
    isActivePrivacyRequestStatus(status) && request.responseDueAt.getTime() < now.getTime();

  return (
    <AdminFormSection>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-sm font-semibold text-fg-default">
            {privacyTypeLabel(request.type, t)} · {request.subjectEmail}
          </p>
          <p className="mt-1 text-xs text-fg-muted">
            {t("privacyRequested")}:{" "}
            {request.createdAt.toISOString().slice(0, 16).replace("T", " ")} UTC ·{" "}
            {t("privacyChannel")}: {privacyChannelLabel(request.channel, t)}{" "}
            {request.handledByUserId
              ? `· ${t("privacyHandledBy")}: ${request.handledByUserId.slice(0, 8)}`
              : `· ${t("privacyUnassigned")}`}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {request.type === "rectification" &&
            isActivePrivacyRequestStatus(status) &&
            !request.rectifiedAt && (
              <Link
                href={`/${locale}/admin/arco/${request.id}/rectify`}
                className="text-xs underline"
                data-testid={`privacy-rectify-${request.id}`}
              >
                {t("privacyRectifyLink")}
              </Link>
            )}
          <AdminStatusBadge status={request.status} label={privacyStatusLabel(status, t)} />
          {overdue && (
            <AdminStatusBadge
              status="overdue"
              tone="danger"
              label={t("privacyOverdue")}
              data-testid={`privacy-overdue-${request.id}`}
            />
          )}
        </div>
      </div>

      <dl className="grid gap-2 text-xs text-fg-muted sm:grid-cols-2">
        <div>
          <dt className="font-semibold text-fg-default">{t("privacyResponseDue")}</dt>
          <dd>{request.responseDueAt.toISOString().slice(0, 10)}</dd>
        </div>
        <div>
          <dt className="font-semibold text-fg-default">{t("privacyExecutionDue")}</dt>
          <dd>{request.executionDueAt?.toISOString().slice(0, 10) ?? "—"}</dd>
        </div>
      </dl>

      {request.details && (
        <p className="whitespace-pre-wrap rounded-control bg-surface-sunken p-3 text-sm text-fg-default">
          {request.details}
        </p>
      )}

      {request.responseSummary && (
        <div
          className="rounded-control border-control border-border-subtle p-3 text-sm"
          data-testid={`privacy-response-${request.id}`}
        >
          <p className="text-xs font-semibold text-fg-default">{t("privacyResponseSummary")}</p>
          <p className="mt-1 whitespace-pre-wrap text-fg-default">{request.responseSummary}</p>
        </div>
      )}

      {request.rectifiedAt && (
        <div
          className="rounded-control border-control border-border-subtle p-3 text-sm"
          data-testid={`privacy-rectification-${request.id}`}
        >
          <p className="text-xs font-semibold text-fg-default">
            {t("privacyRectificationRecorded")}
          </p>
          <p className="mt-1 text-fg-muted">
            {request.rectificationTargetType} · {request.rectificationTargetId} ·{" "}
            {(request.rectificationFields ?? []).join(", ")} ·{" "}
            {request.rectifiedAt.toISOString().slice(0, 16).replace("T", " ")} UTC
          </p>
        </div>
      )}

      {allowed.length > 0 && (
        <form action={updatePrivacyRequestStatusAction} className="flex flex-col gap-2">
          <NativeHiddenInput name="locale" value={locale} />
          <NativeHiddenInput name="id" value={request.id} />
          <Field label={t("privacyResponseSummary")} hint={t("privacyResponseSummaryHint")}>
            <Textarea name="responseSummary" rows={2} maxLength={5000} />
          </Field>
          <div className="flex flex-wrap gap-2">
            {allowed.map((next) => (
              <Button
                key={next}
                type="submit"
                name="status"
                value={next}
                variant="outline"
                size="sm"
                data-testid={`privacy-transition-${next}-${request.id}`}
              >
                {privacyTransitionLabel(next, t)}
              </Button>
            ))}
          </div>
        </form>
      )}
    </AdminFormSection>
  );
}
