import { getTranslations } from "next-intl/server";
import { getCurrentUser } from "@/modules/auth/service";
import { collaboratorService } from "@/modules/collaborators/service";
import {
  saveCollaboratorProfileAction,
  saveCollaboratorAvailabilityAction,
  addAvailabilityExceptionAction,
  deleteAvailabilityExceptionAction,
} from "@/app/actions/portal";

const DAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

function formatMin(mins: number): string {
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

export default async function CollaboratorCalendarPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const user = await getCurrentUser();
  const t = await getTranslations({ locale, namespace: "Collaborator" });

  if (!user) return null;

  const profile = await collaboratorService.ensureCollaboratorProfile(user.id);
  const windows = await collaboratorService.getWeeklyAvailability(user.id);
  const exceptions = await collaboratorService.getExceptions(user.id);

  return (
    <div className="space-y-8" data-testid="collaborator-calendar">
      {/* Accepting Bookings & Timezone */}
      <section className="rounded-xl border border-zinc-200 bg-white p-6 shadow-xs">
        <h2 className="text-lg font-bold text-zinc-900">{t("myCalendar")}</h2>
        <p className="mt-1 text-xs text-zinc-500">{t("calendarSubtitle")}</p>

        <form action={saveCollaboratorProfileAction} className="mt-4 space-y-4">
          <input type="hidden" name="displayName" value={profile.displayName} />
          <input type="hidden" name="bio" value={profile.bio ?? ""} />

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-bold text-zinc-700">{t("timezone")}</label>
              <select
                name="timezone"
                defaultValue={profile.timezone}
                className="mt-1 w-full rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm"
              >
                <option value="America/New_York">America/New_York (EST/EDT)</option>
                <option value="America/Chicago">America/Chicago (CST/CDT)</option>
                <option value="America/Mexico_City">America/Mexico_City (CST)</option>
                <option value="America/Los_Angeles">America/Los_Angeles (PST/PDT)</option>
                <option value="UTC">UTC</option>
              </select>
            </div>
            <div className="flex items-center pt-5">
              <label className="flex items-center gap-2 text-sm font-semibold text-zinc-900">
                <input
                  type="checkbox"
                  name="isAcceptingBookings"
                  defaultChecked={profile.isAcceptingBookings}
                  className="h-4 w-4 rounded border-zinc-300"
                />
                <span>{t("acceptingBookings")}</span>
              </label>
            </div>
          </div>

          <button
            type="submit"
            className="rounded-md bg-zinc-900 px-4 py-2 text-xs font-semibold text-white hover:bg-zinc-800"
          >
            {t("saveSchedule")}
          </button>
        </form>
      </section>

      {/* Weekly Recurring Hours */}
      <section className="rounded-xl border border-zinc-200 bg-white p-6 shadow-xs">
        <h3 className="text-base font-bold text-zinc-900">{t("weeklyHours")}</h3>
        <form action={saveCollaboratorAvailabilityAction} className="mt-4 space-y-3">
          {DAY_NAMES.map((dayName, dayIndex) => {
            const win = windows.find((w) => w.dayOfWeek === dayIndex && w.isActive);
            return (
              <div
                key={dayName}
                className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-zinc-200 p-3 text-sm"
              >
                <label className="flex items-center gap-2 font-medium text-zinc-900 w-36">
                  <input
                    type="checkbox"
                    name={`day_${dayIndex}_enabled`}
                    defaultChecked={Boolean(win)}
                    className="h-4 w-4 rounded border-zinc-300"
                  />
                  <span>{dayName}</span>
                </label>
                <div className="flex items-center gap-2 text-xs">
                  <input
                    type="time"
                    name={`day_${dayIndex}_start`}
                    defaultValue={win ? formatMin(win.startMinutes) : "09:00"}
                    className="rounded border border-zinc-300 px-2 py-1"
                  />
                  <span>to</span>
                  <input
                    type="time"
                    name={`day_${dayIndex}_end`}
                    defaultValue={win ? formatMin(win.endMinutes) : "17:00"}
                    className="rounded border border-zinc-300 px-2 py-1"
                  />
                </div>
              </div>
            );
          })}

          <button
            type="submit"
            className="mt-4 rounded-md bg-zinc-900 px-4 py-2 text-xs font-semibold text-white hover:bg-zinc-800"
          >
            {t("saveSchedule")}
          </button>
        </form>
      </section>

      {/* Date Exceptions / Time Off */}
      <section className="rounded-xl border border-zinc-200 bg-white p-6 shadow-xs">
        <h3 className="text-base font-bold text-zinc-900">{t("exceptionsTitle")}</h3>
        <form action={addAvailabilityExceptionAction} className="mt-4 flex flex-wrap items-end gap-3">
          <div>
            <label className="block text-xs font-bold text-zinc-700">Date</label>
            <input
              type="date"
              name="date"
              required
              className="mt-1 rounded border border-zinc-300 px-3 py-1.5 text-xs"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-zinc-700">Type</label>
            <select name="type" className="mt-1 rounded border border-zinc-300 bg-white px-3 py-1.5 text-xs">
              <option value="blocked">{t("blockDate")}</option>
              <option value="custom_open">Custom Open</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-bold text-zinc-700">Reason</label>
            <input
              type="text"
              name="reason"
              placeholder="Holiday / Conference"
              className="mt-1 rounded border border-zinc-300 px-3 py-1.5 text-xs"
            />
          </div>
          <button
            type="submit"
            className="rounded-md bg-zinc-900 px-4 py-2 text-xs font-semibold text-white hover:bg-zinc-800"
          >
            + {t("addException")}
          </button>
        </form>

        {exceptions.length > 0 && (
          <ul className="mt-4 divide-y divide-zinc-100 border-t border-zinc-100 pt-3 text-xs">
            {exceptions.map((ex) => (
              <li key={ex.id} className="flex items-center justify-between py-2">
                <span>
                  <strong>{new Date(ex.startsAt).toISOString().slice(0, 10)}</strong> — {ex.type} ({ex.reason || "No reason"})
                </span>
                <form action={deleteAvailabilityExceptionAction}>
                  <input type="hidden" name="exceptionId" value={ex.id} />
                  <button type="submit" className="text-red-600 hover:underline">
                    Remove
                  </button>
                </form>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
