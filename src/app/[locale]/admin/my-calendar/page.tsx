import { withListBoundary } from "../_list-boundary";
import { PAGE_SIZE, pageNumber, paginationFooter, type ListQuery } from "../_pagination";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { getCurrentUser } from "@/modules/auth/service";
import { isBookingEnabledForUser } from "@/modules/booking/preference";
import { collaboratorService } from "@/modules/collaborators/service";
import {
  saveCollaboratorProfileAction,
  saveCollaboratorAvailabilityAction,
  addAvailabilityExceptionAction,
  deleteAvailabilityExceptionAction,
} from "@/app/actions/portal";
import { AdminTemplate } from "@/components/surfaces/admin/admin-template";
import { AdminFormSection } from "@/components/surfaces/admin/admin-form-section";
import { AdminEmptyState } from "@/components/surfaces/admin/admin-empty-state";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
// Shared with the server action so the value the page renders and the value the
// action parses can never drift.
import { DAY_NAMES, formatClockTime } from "@/modules/collaborators/availability-time";

/**
 * A native time control.
 *
 * `InputType` is deliberately text-family only (ISS-201), so this uses the
 * browser's own `<input type="time">` and borrows the shared control utilities,
 * exactly like the date field below. It MUST stay `type="time"`: a free-text
 * input accepted anything, and a value the action could not parse used to drop
 * that day's window while the action went on to replace the whole schedule.
 */
function TimeInput({
  name,
  defaultValue,
  ariaLabel,
}: {
  name: string;
  defaultValue: string;
  ariaLabel: string;
}) {
  return (
    <input
      type="time"
      name={name}
      defaultValue={defaultValue}
      aria-label={ariaLabel}
      className="h-control-sm w-28 rounded-control border-control border-border-default bg-surface-card px-control-padding text-sm text-fg-default focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-focus-offset"
    />
  );
}

async function CollaboratorCalendarPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<ListQuery>;
}) {
  const { locale } = await params;
  const user = await getCurrentUser();
  const t = await getTranslations({ locale, namespace: "Collaborator" });

  if (!user) return null;
  if (!(await isBookingEnabledForUser(user.id))) {
    redirect(`/${locale}/admin`);
  }

  const profile = await collaboratorService.ensureCollaboratorProfile(user.id);
  const windows = await collaboratorService.getWeeklyAvailability(user.id);
  const query = await searchParams;
  const page = pageNumber(query.page);
  const result = await collaboratorService.getExceptions(user.id, {
    limit: PAGE_SIZE + 1,
    offset: (page - 1) * PAGE_SIZE,
  });
  const exceptions = result.slice(0, PAGE_SIZE);
  const footer = await paginationFooter(
    locale,
    `/${locale}/admin/my-calendar`,
    query,
    page,
    result.length > PAGE_SIZE,
  );

  return (
    <AdminTemplate
      title={t("myCalendar")}
      description={t("calendarSubtitle")}
      data-testid="collaborator-calendar"
    >
      {/* Accepting Bookings & Timezone */}
      <AdminFormSection title={t("myCalendar")}>
        <form action={saveCollaboratorProfileAction} className="flex flex-col gap-4">
          <input type="hidden" name="displayName" value={profile.displayName} />
          <input type="hidden" name="bio" value={profile.bio ?? ""} />

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label={t("timezone")}>
              <Select name="timezone" defaultValue={profile.timezone}>
                <option value="America/New_York">America/New_York (EST/EDT)</option>
                <option value="America/Chicago">America/Chicago (CST/CDT)</option>
                <option value="America/Mexico_City">America/Mexico_City (CST)</option>
                <option value="America/Los_Angeles">America/Los_Angeles (PST/PDT)</option>
                <option value="UTC">UTC</option>
              </Select>
            </Field>
            <div className="flex flex-col gap-1 pt-5">
              <div className="flex items-center gap-2">
                <Checkbox
                  id="is-accepting-bookings"
                  name="isAcceptingBookings"
                  defaultChecked={profile.isAcceptingBookings}
                />
                <Label htmlFor="is-accepting-bookings">{t("acceptingBookings")}</Label>
              </div>
              <p className="text-xs text-fg-muted">{t("acceptingBookingsHelp")}</p>
            </div>
          </div>

          <div>
            <Button
              type="submit"
              variant="primary"
              size="sm"
              name="isAcceptingBookingsPresent"
              value="1"
            >
              {t("saveSchedule")}
            </Button>
          </div>
        </form>
      </AdminFormSection>

      {/* Weekly Recurring Hours */}
      <AdminFormSection title={t("weeklyHours")}>
        <form action={saveCollaboratorAvailabilityAction} className="flex flex-col gap-3">
          {DAY_NAMES.map((dayName, dayIndex) => {
            const win = windows.find((w) => w.dayOfWeek === dayIndex && w.isActive);
            return (
              <div
                key={dayName}
                className="flex flex-wrap items-center justify-between gap-4 rounded-control border-control border-border-subtle p-3 text-sm"
              >
                <div className="flex w-36 items-center gap-2">
                  <Checkbox
                    id={`day-${dayIndex}-enabled`}
                    name={`day_${dayIndex}_enabled`}
                    defaultChecked={Boolean(win)}
                  />
                  <Label htmlFor={`day-${dayIndex}-enabled`} className="font-medium">
                    {dayName}
                  </Label>
                </div>
                <div className="flex items-center gap-2 text-xs">
                  <TimeInput
                    name={`day_${dayIndex}_start`}
                    defaultValue={win ? formatClockTime(win.startMinutes) : "09:00"}
                    ariaLabel={`${dayName} start`}
                  />
                  <span aria-hidden="true">to</span>
                  <TimeInput
                    name={`day_${dayIndex}_end`}
                    defaultValue={win ? formatClockTime(win.endMinutes) : "17:00"}
                    ariaLabel={`${dayName} end`}
                  />
                </div>
              </div>
            );
          })}

          <div>
            <Button
              type="submit"
              variant="primary"
              size="sm"
              name="isAcceptingBookingsPresent"
              value="1"
            >
              {t("saveSchedule")}
            </Button>
          </div>
        </form>
      </AdminFormSection>

      {/* Date Exceptions / Time Off */}
      <AdminFormSection title={t("exceptionsTitle")}>
        <form action={addAvailabilityExceptionAction} className="flex flex-wrap items-end gap-3">
          <Field label="Date" className="w-full sm:w-auto">
            {/* A native date control: `Input`'s closed `type` union is text-family
                only, so the route-local form uses the browser picker directly and
                relies on `Field` for the label/error association. */}
            <input
              type="date"
              name="date"
              required
              className="h-control-md rounded-control border-control border-border-default bg-surface-card px-control-padding text-sm text-fg-default focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-focus-offset"
            />
          </Field>
          <Field label="Type" className="w-full sm:w-auto">
            <Select name="type" size="md" className="w-max">
              <option value="blocked">{t("blockDate")}</option>
              <option value="custom_open">Custom Open</option>
            </Select>
          </Field>
          <Field label="Reason" className="w-full sm:w-56">
            <Input type="text" name="reason" placeholder="Holiday / Conference" size="md" />
          </Field>
          <Button type="submit" variant="primary" size="sm">
            + {t("addException")}
          </Button>
        </form>

        {exceptions.length === 0 ? (
          <AdminEmptyState
            data-testid="calendar-exceptions-empty"
            title={t("exceptionsTitle")}
            description={t("exceptionsEmptyHint")}
          />
        ) : (
          <ul className="divide-y divide-border-subtle border-t-control border-border-subtle pt-2 text-xs">
            {exceptions.map((ex) => (
              <li key={ex.id} className="flex items-center justify-between py-2">
                <span>
                  <strong>{new Date(ex.startsAt).toISOString().slice(0, 10)}</strong> — {ex.type} (
                  {ex.reason || "No reason"})
                </span>
                <form action={deleteAvailabilityExceptionAction}>
                  <input type="hidden" name="exceptionId" value={ex.id} />
                  <Button type="submit" variant="ghost" size="sm" className="text-status-error">
                    Remove
                  </Button>
                </form>
              </li>
            ))}
          </ul>
        )}
        {footer}
      </AdminFormSection>
    </AdminTemplate>
  );
}

export default withListBoundary(CollaboratorCalendarPage);
