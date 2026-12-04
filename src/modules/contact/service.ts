import { z } from "zod";
import { emailService } from "@/modules/email/service";
import { storeConfig } from "@/config/store.config";

export const ContactMessageSchema = z.object({
  name: z.string().trim().min(1).max(200),
  email: z.string().trim().email().max(255),
  subject: z.string().trim().max(200).optional(),
  orderNumber: z.string().trim().max(100).optional(),
  message: z.string().trim().min(1).max(5000),
});

export type ContactMessageInput = z.infer<typeof ContactMessageSchema>;

function escapeHtml(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

/**
 * Transport-neutral contact-form submission used by `/api/v1/contact`.
 * Kept in its own module while `src/app/actions/contact.ts` is owned by the
 * parallel Stream-A agent (ISS-114); the action delegates here after that
 * ownership window closes.
 */
export async function submitContactMessage(input: ContactMessageInput): Promise<void> {
  const parsed = ContactMessageSchema.parse(input);
  const subject = parsed.subject || "Storefront Inquiry";
  const orderSuffix = parsed.orderNumber ? ` (${parsed.orderNumber})` : "";

  await emailService.send({
    to: storeConfig.brand.email,
    from: `"${parsed.name}" <${parsed.email}>`,
    subject: `[Contact] ${subject}${orderSuffix}`,
    text: `Name: ${parsed.name}\nEmail: ${parsed.email}\nOrder: ${parsed.orderNumber || "N/A"}\n\n${parsed.message}`,
    html: `<p><strong>Name:</strong> ${escapeHtml(parsed.name)}</p><p><strong>Email:</strong> ${escapeHtml(parsed.email)}</p><p><strong>Order:</strong> ${escapeHtml(parsed.orderNumber || "N/A")}</p><p>${escapeHtml(parsed.message).replace(/\n/g, "<br/>")}</p>`,
  });
}
