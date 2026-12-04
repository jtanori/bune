import { redirect } from "next/navigation";

interface AdminBookingsRedirectProps {
  params: Promise<{ locale: string }>;
}

/**
 * The former read-only bookings list moved to the full sessions screen
 * (ISS-117 DASH-P2-AC-01). Old links keep working via redirect; the sessions
 * page enforces `bookings:manage_all` itself.
 */
export default async function AdminBookingsRedirect({ params }: AdminBookingsRedirectProps) {
  const { locale } = await params;
  redirect(`/${locale}/admin/sessions`);
}
