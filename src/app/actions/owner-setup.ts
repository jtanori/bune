"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { getCurrentUser } from "@/modules/auth/service";
import { hasActiveOwner } from "@/modules/authorization/owner-governance";
import {
  claimOwnership,
  isOwnerSetupConfigured,
  OwnerClaimError,
} from "@/modules/identity/owner-bootstrap";
import {
  checkOwnerClaimRateLimit,
  ownerClaimRateLimitKey,
  recordOwnerClaimFailure,
} from "@/modules/identity/owner-claim-rate-limit";

function clientIp(headerStore: Headers): string {
  const forwarded = headerStore.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first;
  }
  return headerStore.get("x-real-ip")?.trim() || "unknown";
}

export async function claimOwnerAction(formData: FormData): Promise<void> {
  const locale = String(formData.get("locale") || "en");
  const setupPath = `/${locale}/owner-setup`;

  const user = await getCurrentUser();
  if (!user) {
    redirect(`/${locale}/login?next=${encodeURIComponent(setupPath)}`);
  }

  if (await hasActiveOwner()) {
    redirect(`/${locale}/admin`);
  }

  if (!isOwnerSetupConfigured()) {
    redirect(`${setupPath}?error=setup_unavailable`);
  }

  const headerStore = await headers();
  const rateKey = ownerClaimRateLimitKey(user.id, clientIp(headerStore));
  if (!checkOwnerClaimRateLimit(rateKey).allowed) {
    redirect(`${setupPath}?error=rate_limited`);
  }

  const token = String(formData.get("token") || "");

  try {
    await claimOwnership({ userId: user.id, email: user.email, token });
  } catch (error) {
    if (!(error instanceof OwnerClaimError)) {
      throw error;
    }
    if (error.code === "owner_exists") {
      redirect(`/${locale}/admin`);
    }
    recordOwnerClaimFailure(rateKey);
    redirect(`${setupPath}?error=${encodeURIComponent(error.code)}`);
  }

  revalidatePath(`/${locale}/admin`);
  revalidatePath(`/${locale}/owner-setup`);
  redirect(`/${locale}/admin`);
}
