import { withListBoundary } from "../_list-boundary";
import { PAGE_SIZE, pageNumber, paginationFooter, type ListQuery } from "../_pagination";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { getCurrentUser } from "@/modules/auth/service";
import { isBookingEnabledForUser } from "@/modules/booking/preference";
import { isStaff } from "@/modules/auth/permissions";
import { collaboratorService } from "@/modules/collaborators/service";
import { updateCollaboratorBookingSessionStatusAction } from "@/app/actions/portal";
import { AdminTemplate } from "@/components/surfaces/admin/admin-template";
import { AdminFormSection } from "@/components/surfaces/admin/admin-form-section";
import { AdminStatusBadge } from "@/components/surfaces/admin/admin-status-badge";
import { AdminEmptyState } from "@/components/surfaces/admin/admin-empty-state";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";

async function CollaboratorSessionsPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<ListQuery>;
}) {
  const { locale } = await params;
  const user = await getCurrentUser();
  const t = await getTranslations({ locale, namespace: "Collaborator" });
  const tBooking = await getTranslations({ locale, namespace: "Booking" });

  if (!user) return null;
  if (!(await isBookingEnabledForUser(user.id))) {
    redirect(`/${locale}/admin`);
  }
  const query = await searchParams;
  const page = pageNumber(query.page);
  const result = await collaboratorService.getCollaboratorSessions(user.id, {
    limit: PAGE_SIZE + 1,
    offset: (page - 1) * PAGE_SIZE,
  });
  const sessions = result.slice(0, PAGE_SIZE);
  const footer = await paginationFooter(
    locale,
    `/${locale}/admin/my-sessions`,
    query,
    page,
    result.length > PAGE_SIZE,
  );

  return (
    <AdminTemplate title={t("mySessions")} description={t("sessionsSubtitle")} headingLevel="h1">
      {sessions.length === 0 ? (
        // State 4 — "no tasks": an empty work queue, not an error and not a
        // filtered-to-nothing list. It says who will fill it and how.
        <AdminEmptyState
          data-testid="my-sessions-empty"
          title={t("noSessions")}
          description={t("noSessionsHint")}
        />
      ) : (
        <div className="space-y-4">
          {sessions.map((s) => (
            <AdminFormSection key={s.id}>
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <p className="font-mono text-sm font-semibold text-fg-default">
                    {s.bookingNumber}
                  </p>
                  <p className="text-xs text-fg-muted">
                    {new Date(s.scheduledStartAt).toUTCString()} ({s.durationMinutes} min)
                  </p>
                  <p className="text-xs text-fg-muted">
                    Customer: {s.customerName || s.customerEmail || "Customer"} · Status:{" "}
                    <AdminStatusBadge status={s.status} />
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {s.meetingUrl && (
                    <Button asChild variant="primary" size="sm">
                      <a href={s.meetingUrl} target="_blank" rel="noreferrer">
                        {tBooking("joinVideoCall")}
                      </a>
                    </Button>
                  )}
                  {s.voiceOnlyUrl && (
                    <Button asChild variant="outline" size="sm">
                      <a href={s.voiceOnlyUrl} target="_blank" rel="noreferrer">
                        {tBooking("joinVoiceOnly")}
                      </a>
                    </Button>
                  )}
                </div>
              </div>

              <form
                action={updateCollaboratorBookingSessionStatusAction}
                className="flex flex-wrap items-center gap-2 border-t-control border-border-subtle pt-3"
              >
                <input type="hidden" name="bookingId" value={s.id} />
                <Input
                  type="text"
                  name="collaboratorNotes"
                  size="sm"
                  defaultValue={s.collaboratorNotes ?? ""}
                  placeholder={t("sessionNotes")}
                  aria-label={t("sessionNotes")}
                  className="min-w-40 flex-1"
                />
                {/* Option list mirrors the booking state machine (F7): collaborators
                    may only complete or no-show; other transitions are denied
                    server-side, so they are not offered. The current status stays
                    selectable as a no-op when it is not one of the two targets. */}
                <Select
                  name="status"
                  size="sm"
                  defaultValue={s.status}
                  aria-label={t("sessions")}
                  className="w-max"
                >
                  {isStaff(user.role) ? (
                    <>
                      <option value="confirmed">confirmed</option>
                      <option value="completed">{t("markCompleted")}</option>
                      <option value="no_show">{t("markNoShow")}</option>
                      <option value="cancelled">cancelled</option>
                    </>
                  ) : (
                    <>
                      {s.status !== "completed" && s.status !== "no_show" && (
                        <option value={s.status}>{s.status}</option>
                      )}
                      <option value="completed">{t("markCompleted")}</option>
                      <option value="no_show">{t("markNoShow")}</option>
                    </>
                  )}
                </Select>
                <Button type="submit" variant="primary" size="sm">
                  {t("saveProfile")}
                </Button>
              </form>
            </AdminFormSection>
          ))}
        </div>
      )}
      {footer}
    </AdminTemplate>
  );
}

export default withListBoundary(CollaboratorSessionsPage);
