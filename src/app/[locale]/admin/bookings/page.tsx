import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { db } from "@/infrastructure/db/client";
import { bookings } from "@/infrastructure/db/schema";
import { desc } from "drizzle-orm";
import { getCurrentUser } from "@/modules/auth/service";
import { can } from "@/modules/auth/permissions";

export default async function AdminBookingsPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const actor = await getCurrentUser();
  if (!actor || !can(actor.role, "bookings:manage_all")) {
    redirect(`/${locale}/admin`);
  }

  const t = await getTranslations({ locale, namespace: "Admin" });
  const allBookings = await db.select().from(bookings).orderBy(desc(bookings.scheduledStartAt));

  return (
    <div className="rounded-xl border border-zinc-200 bg-white p-6 shadow-xs">
      <h2 className="text-xl font-bold text-zinc-900">{t("allBookings")}</h2>
      {allBookings.length === 0 ? (
        <p className="mt-4 text-sm text-zinc-500">No bookings recorded yet.</p>
      ) : (
        <div className="mt-4 overflow-x-auto">
          <table className="min-w-full divide-y divide-zinc-200 text-sm">
            <thead>
              <tr className="text-left text-xs font-bold uppercase text-zinc-500">
                <th className="py-3 pr-4">Booking #</th>
                <th className="px-4 py-3">Start (UTC)</th>
                <th className="px-4 py-3">Duration</th>
                <th className="px-4 py-3">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100">
              {allBookings.map((b) => (
                <tr key={b.id}>
                  <td className="py-3 pr-4 font-mono font-medium">{b.bookingNumber}</td>
                  <td className="px-4 py-3 text-xs">{new Date(b.scheduledStartAt).toUTCString()}</td>
                  <td className="px-4 py-3 text-xs">{b.durationMinutes} min</td>
                  <td className="px-4 py-3 capitalize">{b.status}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
