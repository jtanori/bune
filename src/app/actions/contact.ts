"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/modules/auth/service";
import { can } from "@/modules/auth/permissions";
import {
  CONTACT_HONEYPOT_FIELD,
  ContactError,
  submitContactMessage,
  updateContactMessageStatus,
} from "@/modules/contact/service";

/**
 * Contact form submission (ISS-167, STOREFRONT-AUDIT F-S01/F-S02).
 *
 * The previous implementation wrapped the mail send in `try { } catch { }` and
 * always returned `{ success: true }`, so a mail outage silently destroyed every
 * enquiry. This action reports the real outcome:
 *
 * - `sent`     — stored and the store was notified.
 * - `stored`   — stored, but notification failed. Honest message: the message
 *                is safe and will be seen in the admin inbox.
 * - `invalid`  — validation failed; field errors are returned for display.
 * - `limited`  — rate limited; ask the visitor to retry later.
 * - `unavailable` — the write itself failed; nothing was stored.
 */
export type ContactFormStatus = "sent" | "stored" | "invalid" | "limited" | "unavailable";

export interface ContactFormResult {
  status: ContactFormStatus;
  fieldErrors?: Record<string, string>;
  retryAfterMs?: number;
}

export async function submitContactFormAction(formData: FormData): Promise<ContactFormResult> {
  const raw = {
    name: String(formData.get("name") || "").trim(),
    email: String(formData.get("email") || "").trim(),
    subject: String(formData.get("subject") || "").trim(),
    orderNumber: String(formData.get("orderNumber") || "").trim(),
    message: String(formData.get("message") || "").trim(),
  };

  const input = {
    name: raw.name,
    email: raw.email,
    subject: raw.subject || undefined,
    orderNumber: raw.orderNumber || undefined,
    message: raw.message,
  };

  let result;
  try {
    // Shared with POST /api/v1/contact. The honeypot is read here because only
    // the form carries it; a tripped honeypot returns the success shape so a
    // bot learns nothing, and no row is written.
    result = await submitContactMessage(input, {
      honeypot: formData.get(CONTACT_HONEYPOT_FIELD),
    });
  } catch {
    // The insert itself failed. Say so rather than pretending the enquiry was
    // received — that is the exact failure mode this issue exists to remove.
    return { status: "unavailable" };
  }

  switch (result.status) {
    case "stored":
      return { status: "sent" };
    case "stored_notification_failed":
      return { status: "stored" };
    case "invalid":
      return { status: "invalid", fieldErrors: result.fieldErrors };
    case "dropped":
      // A rate-limited visitor gets a retry hint; a honeypot trip gets a
      // success shape so bots cannot distinguish drop reasons. We cannot tell
      // them apart from the return value by design, so the action reports
      // `limited` only when the limiter supplied a retry window.
      return result.retryAfterMs
        ? { status: "limited", retryAfterMs: result.retryAfterMs }
        : { status: "sent" };
    default:
      return { status: "unavailable" };
  }
}

/**
 * Admin status transition for `/admin/contact` (ISS-167 AC4).
 * Capability-gated server-side; the page check is a convenience, not the
 * control. A failure redirects back with an error code so the list stays
 * truthful about what happened.
 */
export async function updateContactStatusAction(formData: FormData): Promise<void> {
  const locale = String(formData.get("locale") || "en");
  const id = String(formData.get("id") || "");
  const status = String(formData.get("status") || "");

  const user = await getCurrentUser();
  if (!user || !can(user.role, "contact:manage")) {
    redirect(`/${locale}/login`);
  }

  try {
    await updateContactMessageStatus({ id, status, actorUserId: user.id });
  } catch (error) {
    const code = error instanceof ContactError ? error.code : "error";
    redirect(`/${locale}/admin/contact?error=${code}`);
  }

  revalidatePath(`/${locale}/admin/contact`);
  redirect(`/${locale}/admin/contact?updated=1`);
}
