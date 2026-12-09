"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/modules/auth/service";
import { can } from "@/modules/auth/permissions";
import {
  createPrivacyRequest,
  PrivacyRequestError,
  updatePrivacyRequest,
  type PrivacyRequestStatus,
  type PrivacyRequestType,
} from "@/modules/privacy/requests";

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
