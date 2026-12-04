"use server";

import { submitContactMessage } from "@/modules/contact/service";

export async function submitContactFormAction(formData: FormData): Promise<{ success: boolean }> {
  const name = String(formData.get("name") || "").trim();
  const email = String(formData.get("email") || "").trim();
  const subject = String(formData.get("subject") || "Storefront Inquiry").trim();
  const orderNumber = String(formData.get("orderNumber") || "").trim();
  const message = String(formData.get("message") || "").trim();

  if (!name || !email || !message) {
    return { success: false };
  }

  try {
    // Shared with POST /api/v1/contact. Delivery stays best-effort: a paused
    // mail container must not block the storefront form.
    await submitContactMessage({
      name,
      email,
      subject: subject || undefined,
      orderNumber: orderNumber || undefined,
      message,
    });
  } catch {
    // Graceful fallback if the mail container is paused
  }

  return { success: true };
}
