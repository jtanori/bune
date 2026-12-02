"use server";

import { emailService } from "@/modules/email/service";
import { storeConfig } from "@/config/store.config";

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
    const escapeHtml = (value: string) =>
      value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

    await emailService.send({
      to: storeConfig.brand.email,
      from: `"${name}" <${email}>`,
      subject: `[Contact] ${subject}${orderNumber ? ` (${orderNumber})` : ""}`,
      text: `Name: ${name}\nEmail: ${email}\nOrder: ${orderNumber || "N/A"}\n\n${message}`,
      html: `<p><strong>Name:</strong> ${escapeHtml(name)}</p><p><strong>Email:</strong> ${escapeHtml(email)}</p><p><strong>Order:</strong> ${escapeHtml(orderNumber || "N/A")}</p><p>${escapeHtml(message).replace(/\n/g, "<br/>")}</p>`,
    });
  } catch {
    // Graceful fallback if the mail container is paused
  }

  return { success: true };
}
