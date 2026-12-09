"use server";

import { redirect } from "next/navigation";
import { confirmUnsubscribe } from "@/modules/marketing/unsubscribe-service";

/**
 * Newsletter unsubscribe confirmation (ISS-127 AC-06).
 *
 * Only the POST action mutates. The GET page never calls this, so a mail
 * scanner or a link prefetch that follows the URL in an email cannot opt a
 * subscriber out; the human has to press the button.
 *
 * The result is surfaced through the query string so the page stays a server
 * component and the redirect is a real navigation (reloading it does not
 * re-submit — the browser re-issues a GET).
 */
export async function confirmUnsubscribeAction(formData: FormData): Promise<void> {
  const locale = String(formData.get("locale") || "en");
  const token = formData.get("token");

  const result = await confirmUnsubscribe({
    token: typeof token === "string" ? token : null,
  });

  redirect(`/${locale}/unsubscribe?status=${encodeURIComponent(result.outcome)}`);
}
