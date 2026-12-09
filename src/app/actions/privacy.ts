"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/modules/auth/service";
import { can } from "@/modules/auth/permissions";
import { consumeRateLimit } from "@/modules/rate-limit/service";
import {
  createPrivacyRequest,
  PrivacyRequestError,
  updatePrivacyRequest,
  type PrivacyRequestStatus,
  type PrivacyRequestType,
} from "@/modules/privacy/requests";
import {
  applyContactRectification,
  RectificationError,
  type AddressType,
} from "@/modules/privacy/rectification";
import {
  AccountDeletionError,
  cancelAccountDeletion,
  enqueueAccountDeletionJob,
  requestAccountDeletion,
  verifyAccountReauthentication,
} from "@/modules/privacy/deletion";
import {
  confirmEmailVerification,
  EmailVerificationError,
  sendEmailVerification,
} from "@/modules/privacy/email-verification";

const ADMIN_PATH = "/admin/arco";

function errorCode(error: unknown): string {
  return error instanceof PrivacyRequestError ? error.code : "error";
}

/**
 * Records an offline/email ARCO request from the admin inbox (ISS-163).
 *
 * `userId` is intentionally null: an admin recording an email request has not
 * proven that the sender controls an account. The subject email is the
 * identity reference until the operator verifies it.
 */
export async function createPrivacyRequestAction(formData: FormData): Promise<void> {
  const locale = String(formData.get("locale") || "en");
  const actor = await getCurrentUser();
  if (!actor || !can(actor.role, "privacy:manage")) {
    redirect(`/${locale}/login`);
  }

  const type = String(formData.get("type") || "");
  const subjectEmail = String(formData.get("subjectEmail") || "");
  const details = String(formData.get("details") || "");

  try {
    await createPrivacyRequest({
      type: type as PrivacyRequestType,
      channel: "admin",
      subjectEmail,
      details,
      userId: null,
      actorUserId: actor.id,
    });
  } catch (error) {
    redirect(`/${locale}${ADMIN_PATH}?error=${errorCode(error)}`);
  }

  revalidatePath(`/${locale}${ADMIN_PATH}`);
  redirect(`/${locale}${ADMIN_PATH}?updated=created`);
}

/** Applies one inbox transition. The service enforces the state machine/audit. */
export async function updatePrivacyRequestStatusAction(formData: FormData): Promise<void> {
  const locale = String(formData.get("locale") || "en");
  const actor = await getCurrentUser();
  if (!actor || !can(actor.role, "privacy:manage")) {
    redirect(`/${locale}/login`);
  }

  const id = String(formData.get("id") || "");
  const status = String(formData.get("status") || "") as PrivacyRequestStatus;
  const responseSummary = String(formData.get("responseSummary") || "");

  try {
    await updatePrivacyRequest({
      id,
      status,
      actorUserId: actor.id,
      responseSummary,
    });
  } catch (error) {
    redirect(`/${locale}${ADMIN_PATH}?error=${errorCode(error)}`);
  }

  revalidatePath(`/${locale}${ADMIN_PATH}`);
  redirect(`/${locale}${ADMIN_PATH}?updated=1`);
}

function optionalText(formData: FormData, name: string): string | undefined {
  const raw = formData.get(name);
  if (raw === null) return undefined;
  const value = String(raw).trim();
  return value.length > 0 ? value : undefined;
}

/**
 * Applies a staff-mediated contact correction to an open order or booking
 * (ISS-163 / ADR-043 §4). The service enforces the rectification request,
 * open-record policy, audit rows, and no-PII rule.
 */
export async function applyRectificationAction(formData: FormData): Promise<void> {
  const locale = String(formData.get("locale") || "en");
  const actor = await getCurrentUser();
  if (!actor || !can(actor.role, "privacy:manage")) {
    redirect(`/${locale}/login`);
  }

  const id = String(formData.get("id") || "");
  const targetType = String(formData.get("targetType") || "");

  try {
    if (!id) throw new RectificationError("not_found", "Privacy request not found");
    if (targetType === "order") {
      const guestEmail = optionalText(formData, "guestEmail");
      const addressType: AddressType =
        String(formData.get("addressType") || "") === "billing" ? "billing" : "shipping";
      const addressValues = {
        fullName: optionalText(formData, "fullName"),
        line1: optionalText(formData, "line1"),
        line2: optionalText(formData, "line2"),
        city: optionalText(formData, "city"),
        state: optionalText(formData, "state"),
        postalCode: optionalText(formData, "postalCode"),
        country: optionalText(formData, "country"),
      };
      const clearLine2 = formData.get("clearLine2") === "on";
      const hasAddress = Object.values(addressValues).some((value) => value !== undefined);
      await applyContactRectification({
        requestId: id,
        actorUserId: actor.id,
        targetType: "order",
        orderNumber: String(formData.get("orderNumber") || ""),
        ...(guestEmail ? { guestEmail } : {}),
        ...(hasAddress
          ? {
              address: {
                type: addressType,
                address: {
                  fullName: addressValues.fullName ?? "",
                  line1: addressValues.line1 ?? "",
                  line2: clearLine2 ? "" : addressValues.line2,
                  city: addressValues.city ?? "",
                  state: addressValues.state ?? "",
                  postalCode: addressValues.postalCode ?? "",
                  country: addressValues.country ?? "",
                },
              },
            }
          : {}),
      });
    } else if (targetType === "booking") {
      const customerName = optionalText(formData, "customerName");
      const customerEmail = optionalText(formData, "customerEmail");
      await applyContactRectification({
        requestId: id,
        actorUserId: actor.id,
        targetType: "booking",
        bookingNumber: String(formData.get("bookingNumber") || ""),
        ...(customerName !== undefined ? { customerName } : {}),
        ...(customerEmail !== undefined ? { customerEmail } : {}),
      });
    } else {
      throw new RectificationError("invalid_fields", "Choose an order or booking");
    }
  } catch (error) {
    const code = error instanceof RectificationError ? error.code : "error";
    redirect(`/${locale}${ADMIN_PATH}/${id}/rectify?error=${code}`);
  }

  revalidatePath(`/${locale}${ADMIN_PATH}`);
  redirect(`/${locale}${ADMIN_PATH}?updated=rectified`);
}

/**
 * Requests deletion from the account security tab. The API route shares the same
 * service; both require password (and TOTP when enabled) plus the literal
 * DELETE confirmation.
 */
export async function requestAccountDeletionAction(formData: FormData): Promise<void> {
  const locale = String(formData.get("locale") || "en");
  const actor = await getCurrentUser();
  if (!actor) redirect(`/${locale}/login`);

  try {
    await verifyAccountReauthentication({
      userId: actor.id,
      password: String(formData.get("password") || ""),
      totpCode: String(formData.get("totpCode") || ""),
    });
    const created = await requestAccountDeletion({
      userId: actor.id,
      confirmation: String(formData.get("confirmation") || ""),
    });
    await enqueueAccountDeletionJob(created);
  } catch (error) {
    const code = error instanceof AccountDeletionError ? error.code : "error";
    redirect(`/${locale}/account?tab=security&deletionError=${code}`);
  }

  revalidatePath(`/${locale}/account`);
  redirect(`/${locale}/account?tab=security&deletionRequested=1`);
}

/** Cancels a scheduled deletion during the grace period. */
export async function cancelAccountDeletionAction(formData: FormData): Promise<void> {
  const locale = String(formData.get("locale") || "en");
  const actor = await getCurrentUser();
  if (!actor) redirect(`/${locale}/login`);

  try {
    await cancelAccountDeletion({ userId: actor.id });
  } catch (error) {
    const code = error instanceof AccountDeletionError ? error.code : "error";
    redirect(`/${locale}/account?tab=security&deletionError=${code}`);
  }

  revalidatePath(`/${locale}/account`);
  redirect(`/${locale}/account?tab=security&deletionCancelled=1`);
}

/** Sends a verification link to the current account email. */
export async function sendEmailVerificationAction(formData: FormData): Promise<void> {
  const locale = String(formData.get("locale") || "en");
  const actor = await getCurrentUser();
  if (!actor) redirect(`/${locale}/login`);

  const decision = await consumeRateLimit("email_verification", `user:${actor.id}`);
  if (decision && !decision.allowed) {
    redirect(`/${locale}/account?tab=security&emailError=rate_limited`);
  }

  try {
    await sendEmailVerification({
      userId: actor.id,
      email: actor.email,
      purpose: "verify",
      locale,
    });
  } catch (error) {
    const code = error instanceof EmailVerificationError ? error.code : "error";
    redirect(`/${locale}/account?tab=security&emailError=${code}`);
  }

  revalidatePath(`/${locale}/account`);
  redirect(`/${locale}/account?tab=security&emailVerificationSent=1`);
}

/** Starts a verified email change; the address changes only after confirmation. */
export async function requestEmailChangeAction(formData: FormData): Promise<void> {
  const locale = String(formData.get("locale") || "en");
  const actor = await getCurrentUser();
  if (!actor) redirect(`/${locale}/login`);

  const newEmail = String(formData.get("newEmail") || "").trim();
  if (!newEmail || newEmail.toLowerCase() === actor.email.toLowerCase()) {
    redirect(`/${locale}/account?tab=security&emailError=email_unchanged`);
  }

  const decision = await consumeRateLimit("email_change", `user:${actor.id}`);
  if (decision && !decision.allowed) {
    redirect(`/${locale}/account?tab=security&emailError=rate_limited`);
  }

  try {
    await verifyAccountReauthentication({
      userId: actor.id,
      password: String(formData.get("password") || ""),
      totpCode: String(formData.get("totpCode") || ""),
    });
    await sendEmailVerification({
      userId: actor.id,
      email: newEmail,
      purpose: "change_email",
      locale,
    });
  } catch (error) {
    const code =
      error instanceof AccountDeletionError || error instanceof EmailVerificationError
        ? error.code
        : "error";
    redirect(`/${locale}/account?tab=security&emailError=${code}`);
  }

  revalidatePath(`/${locale}/account`);
  redirect(`/${locale}/account?tab=security&emailChangeSent=1`);
}

/** Confirms the emailed token. An email change revokes sessions, so it re-logins. */
export async function confirmEmailVerificationAction(formData: FormData): Promise<void> {
  const locale = String(formData.get("locale") || "en");
  const token = String(formData.get("token") || "");

  let changed = false;
  try {
    const confirmed = await confirmEmailVerification({ token });
    changed = confirmed.purpose === "change_email";
  } catch (error) {
    const code = error instanceof EmailVerificationError ? error.code : "error";
    redirect(`/${locale}/account/verify-email?error=${code}`);
  }

  if (changed) {
    redirect(`/${locale}/login?emailChanged=1`);
  }
  redirect(`/${locale}/account?tab=security&emailVerified=1`);
}
