"use server";

import { headers } from "next/headers";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/modules/auth/service";
import { can } from "@/modules/auth/permissions";
import {
  CONTACT_HONEYPOT_FIELD,
  ContactError,
  consentAccepted,
  addContactInternalNote,
  assignContactMessage,
  bulkUpdateContactMessages,
  deleteContactMessage,
  replyToContactMessage,
  retryContactNotification,
  setContactMessageTags,
  submitContactMessage,
  updateContactMessageStatus,
} from "@/modules/contact/service";
import { resolveCommunicationsConsent } from "@/modules/compliance/communications-consent";

/**
 * Contact form submission (ISS-167, consent added by ISS-127 Phase D).
 *
 * The previous implementation wrapped the mail send in `try { } catch { }` and
 * always returned `{ success: true }`, so a mail outage silently destroyed every
 * enquiry. This action reports the real outcome:
 *
 * - `sent`     — stored and the store was notified.
 * - `stored`   — stored, but notification failed. Honest message: the message
 *                is safe and will be seen in the admin inbox.
 * - `invalid`  — validation failed; field errors are returned for display.
 * - `consent_required` — the privacy checkbox was not accepted; nothing stored.
 * - `limited`  — rate limited; ask the visitor to retry later.
 * - `unavailable` — the write itself failed; nothing was stored.
 */
export type ContactFormStatus =
  "sent" | "stored" | "invalid" | "consent_required" | "limited" | "unavailable";

export interface ContactFormResult {
  status: ContactFormStatus;
  fieldErrors?: Record<string, string>;
  retryAfterMs?: number;
}

export async function submitContactFormAction(
  formData: FormData,
  locale: string = "en",
): Promise<ContactFormResult> {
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

  // Consent is checked before anything is stored, and the version is resolved
  // server-side from the legal bundle — never trusted from the form.
  const consent = consentAccepted(formData.get("consent"));
  let consentVersion: string | null = null;
  if (consent) {
    try {
      consentVersion = (await resolveCommunicationsConsent(locale)).version;
    } catch {
      // A legal read that throws (only possible for an unsupported locale) is
      // still not permission to store an unproven acceptance.
      consentVersion = null;
    }
  }

  const requestHeaders = await headers();
  const ip =
    requestHeaders.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    requestHeaders.get("x-real-ip") ||
    undefined;

  let result;
  try {
    // Shared with POST /api/v1/contact. The honeypot is read here because only
    // the form carries it; a tripped honeypot returns the success shape so a
    // bot learns nothing, and no row is written.
    result = await submitContactMessage(input, {
      ip,
      honeypot: formData.get(CONTACT_HONEYPOT_FIELD),
      consent,
      consentVersion,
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
    case "consent_required":
      return { status: "consent_required" };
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

/**
 * Re-sends the store notification for a message whose first attempt failed.
 * This is why persist-first matters: the enquiry survived the outage, so the
 * fix is a retry, not asking the visitor to send it again.
 */
export async function retryContactNotificationAction(formData: FormData): Promise<void> {
  const locale = String(formData.get("locale") || "en");
  const id = String(formData.get("id") || "");

  const user = await getCurrentUser();
  if (!user || !can(user.role, "contact:manage")) {
    redirect(`/${locale}/login`);
  }

  let outcome = "error";
  try {
    outcome = await retryContactNotification({ id, actorUserId: user.id });
  } catch (error) {
    const code = error instanceof ContactError ? error.code : "error";
    redirect(`/${locale}/admin/contact?error=${code}`);
  }

  revalidatePath(`/${locale}/admin/contact`);
  redirect(`/${locale}/admin/contact?retried=${outcome}`);
}

/**
 * Hard delete with confirmation (the form carries `confirm=1`, rendered only
 * after an explicit second click). Audited by the service.
 */
export async function deleteContactMessageAction(formData: FormData): Promise<void> {
  const locale = String(formData.get("locale") || "en");
  const id = String(formData.get("id") || "");
  if (String(formData.get("confirm") || "") !== "1") {
    redirect(`/${locale}/admin/contact?error=confirmation_required`);
  }

  const user = await getCurrentUser();
  if (!user || !can(user.role, "contact:manage")) {
    redirect(`/${locale}/login`);
  }

  try {
    await deleteContactMessage({ id, actorUserId: user.id });
  } catch (error) {
    const code = error instanceof ContactError ? error.code : "error";
    redirect(`/${locale}/admin/contact?error=${code}`);
  }

  revalidatePath(`/${locale}/admin/contact`);
  redirect(`/${locale}/admin/contact?deleted=1`);
}

/**
 * Reply by email and record the thread entry (ISS-175). Capability-gated
 * server-side; the generated reply is visible only after the provider accepts.
 */
export async function replyContactMessageAction(formData: FormData): Promise<void> {
  const locale = String(formData.get("locale") || "en");
  const id = String(formData.get("id") || "");
  const body = String(formData.get("body") || "");

  const user = await getCurrentUser();
  if (!user || !can(user.role, "contact:manage")) {
    redirect(`/${locale}/login`);
  }

  try {
    await replyToContactMessage({ id, actorUserId: user.id, body });
  } catch (error) {
    const code = error instanceof ContactError ? error.code : "error";
    redirect(`/${locale}/admin/contact/${id}?error=${code}`);
  }

  redirect(`/${locale}/admin/contact/${id}?updated=reply`);
}

/** Internal note. Never emailed; audited by the service. */
export async function addContactNoteAction(formData: FormData): Promise<void> {
  const locale = String(formData.get("locale") || "en");
  const id = String(formData.get("id") || "");
  const body = String(formData.get("body") || "");

  const user = await getCurrentUser();
  if (!user || !can(user.role, "contact:manage")) {
    redirect(`/${locale}/login`);
  }

  try {
    await addContactInternalNote({ id, actorUserId: user.id, body });
  } catch (error) {
    const code = error instanceof ContactError ? error.code : "error";
    redirect(`/${locale}/admin/contact/${id}?error=${code}`);
  }

  redirect(`/${locale}/admin/contact/${id}?updated=note`);
}

export async function assignContactMessageAction(formData: FormData): Promise<void> {
  const locale = String(formData.get("locale") || "en");
  const id = String(formData.get("id") || "");
  const raw = String(formData.get("assignee") || "").trim();

  const user = await getCurrentUser();
  if (!user || !can(user.role, "contact:manage")) {
    redirect(`/${locale}/login`);
  }

  try {
    await assignContactMessage({
      id,
      actorUserId: user.id,
      assigneeUserId: raw || null,
    });
  } catch (error) {
    const code = error instanceof ContactError ? error.code : "error";
    redirect(`/${locale}/admin/contact/${id}?error=${code}`);
  }

  redirect(`/${locale}/admin/contact/${id}?updated=assignment`);
}

export async function setContactMessageTagsAction(formData: FormData): Promise<void> {
  const locale = String(formData.get("locale") || "en");
  const id = String(formData.get("id") || "");
  const tags = String(formData.get("tags") || "")
    .split(",")
    .map((tag) => tag.trim())
    .filter(Boolean);

  const user = await getCurrentUser();
  if (!user || !can(user.role, "contact:manage")) {
    redirect(`/${locale}/login`);
  }

  try {
    await setContactMessageTags({ id, actorUserId: user.id, tags });
  } catch (error) {
    const code = error instanceof ContactError ? error.code : "error";
    redirect(`/${locale}/admin/contact/${id}?error=${code}`);
  }

  redirect(`/${locale}/admin/contact/${id}?updated=tags`);
}

/** Bulk status/spam/restore/delete over the selected inbox rows. */
export async function bulkContactMessagesAction(formData: FormData): Promise<void> {
  const locale = String(formData.get("locale") || "en");
  const action = String(formData.get("action") || "");
  const ids = formData
    .getAll("ids")
    .map((value) => String(value))
    .filter(Boolean);
  if (!["read", "spam", "open", "delete"].includes(action)) {
    redirect(`/${locale}/admin/contact?error=invalid_input`);
  }
  if (action === "delete" && String(formData.get("confirm") || "") !== "1") {
    redirect(`/${locale}/admin/contact?error=confirmation_required`);
  }

  const user = await getCurrentUser();
  if (!user || !can(user.role, "contact:manage")) {
    redirect(`/${locale}/login`);
  }

  let result = { updated: 0, skipped: 0 };
  try {
    result = await bulkUpdateContactMessages({
      ids,
      action: action as "read" | "spam" | "open" | "delete",
      actorUserId: user.id,
    });
  } catch (error) {
    const code = error instanceof ContactError ? error.code : "error";
    redirect(`/${locale}/admin/contact?error=${code}`);
  }

  const requested = String(formData.get("returnTo") || "");
  const base = requested.startsWith(`/${locale}/admin/contact`)
    ? requested.split("?")[0]
    : `/${locale}/admin/contact`;
  const params = new URLSearchParams(requested.split("?")[1] ?? "");
  params.set("updated", "bulk");
  params.set("count", String(result.updated));
  params.set("skipped", String(result.skipped));
  redirect(`${base}?${params.toString()}`);
}
