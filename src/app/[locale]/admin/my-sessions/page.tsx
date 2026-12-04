import { getTranslations } from "next-intl/server";
import { getCurrentUser } from "@/modules/auth/service";
import { isStaff } from "@/modules/auth/permissions";
import { collaboratorService } from "@/modules/collaborators/service";
import { updateBookingSessionStatusAction } from "@/app/actions/portal";

export default async function CollaboratorSessionsPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const user = await getCurrentUser();
  const t = await getTranslations({ locale, namespace: "Collaborator" });
  const tBooking = await getTranslations({ locale, namespace: "Booking" });

  if (!user) return null;
  const sessions = await collaboratorService.getCollaboratorSessions(user.id);

  return (
    <div className="rounded-xl border border-zinc-200 bg-white p-6 shadow-xs">
      <h2 className="text-xl font-bold text-zinc-900">{t("mySessions")}</h2>
      <p className="mt-1 text-xs text-zinc-500">{t("sessionsSubtitle")}</p>

      {sessions.length === 0 ? (
        <p className="mt-6 text-sm text-zinc-500">{t("noSessions")}</p>
      ) : (
        <div className="mt-6 space-y-4">
          {sessions.map((s) => (
            <div key={s.id} className="rounded-lg border border-zinc-200 p-4">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <p className="font-mono text-sm font-bold text-zinc-900">{s.bookingNumber}</p>
                  <p className="text-xs text-zinc-600">
                    {new Date(s.scheduledStartAt).toUTCString()} ({s.durationMinutes} min)
                  </p>
                  <p className="text-xs text-zinc-500">
                    Customer: {s.customerName || s.customerEmail || "Customer"} · Status: <strong>{s.status}</strong>
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {s.meetingUrl && (
                    <a
                      href={s.meetingUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="rounded bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500"
                    >
                      {tBooking("joinVideoCall")}
                    </a>
                  )}
                  {s.voiceOnlyUrl && (
                    <a
                      href={s.voiceOnlyUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="rounded border border-zinc-300 px-3 py-1.5 text-xs font-semibold text-zinc-700 hover:bg-zinc-50"
                    >
                      {tBooking("joinVoiceOnly")}
                    </a>
                  )}
                </div>
              </div>

              <form action={updateBookingSessionStatusAction} className="mt-3 flex flex-wrap items-center gap-2 border-t border-zinc-100 pt-3">
                <input type="hidden" name="bookingId" value={s.id} />
                <input
                  type="text"
                  name="collaboratorNotes"
                  defaultValue={s.collaboratorNotes ?? ""}
                  placeholder={t("sessionNotes")}
                  className="flex-1 rounded border border-zinc-300 px-2.5 py-1 text-xs"
                />
                {/* Option list mirrors the booking state machine (F7): collaborators
                    may only complete or no-show; other transitions are denied
                    server-side, so they are not offered. The current status stays
                    selectable as a no-op when it is not one of the two targets. */}
                <select name="status" defaultValue={s.status} className="rounded border border-zinc-300 bg-white px-2 py-1 text-xs">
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
                </select>
                <button type="submit" className="rounded bg-zinc-900 px-3 py-1 text-xs font-semibold text-white">
                  Save
                </button>
              </form>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
