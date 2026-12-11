import { eq } from "drizzle-orm";
import { db } from "@/infrastructure/db/client";
import { collaboratorProfiles } from "@/infrastructure/db/schema";

/**
 * Per-user booking preference (ISS-216).
 *
 * Reuses `collaborator_profiles.is_accepting_bookings`: the column already
 * exists, defaults true, and controls public availability. A portal user with
 * no profile is treated as enabled, matching the default; reading the
 * preference never creates a profile.
 */
export function resolveBookingPreference(
  profile: { isAcceptingBookings: boolean } | null | undefined,
): boolean {
  return profile?.isAcceptingBookings ?? true;
}

export async function isBookingEnabledForUser(userId: string): Promise<boolean> {
  const [profile] = await db
    .select({ isAcceptingBookings: collaboratorProfiles.isAcceptingBookings })
    .from(collaboratorProfiles)
    .where(eq(collaboratorProfiles.userId, userId))
    .limit(1);
  return resolveBookingPreference(profile);
}
