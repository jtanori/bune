import { EmailSendResult, SendEmailOptions } from "./types";

export async function sendResendEmail(
  options: SendEmailOptions,
  apiKey: string,
): Promise<EmailSendResult> {
  // Resolved by the caller from the admin setting (ADR-034), never read here.
  const fromEmail = options.from || "Commerce Starter <orders@commerce.local>";

  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from: fromEmail,
      to: [options.to],
      subject: options.subject,
      html: options.html,
      text: options.text,
      // Resend expects `reply_to`; omitted unless requested (ISS-167).
      ...(options.replyTo ? { reply_to: options.replyTo } : {}),
    }),
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`Resend API error (${response.status}): ${errorText}`);
  }

  const data = (await response.json()) as { id: string };
  return { id: data.id, provider: "resend", success: true };
}
