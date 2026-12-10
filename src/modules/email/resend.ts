import { EmailSendResult, SendEmailOptions } from "./types";
import { EmailDeliveryError } from "./errors";

export async function sendResendEmail(
  options: SendEmailOptions,
  apiKey: string,
): Promise<EmailSendResult> {
  // Resolved by the caller from the admin setting (ADR-034), never read here.
  const fromEmail = options.from || "Commerce Starter <orders@commerce.local>";

  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    signal: AbortSignal.timeout(15_000),
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
      ...(options.idempotencyKey ? { "Idempotency-Key": options.idempotencyKey } : {}),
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
    const confirmed = response.status >= 400 && response.status < 500;
    let errorText = "";
    let readError: unknown;
    try {
      errorText = await response.text();
    } catch (error) {
      // A body-read failure must not turn a definite 4xx into an unknown
      // outcome; keep the status classification and preserve the read error.
      readError = error;
    }
    throw new EmailDeliveryError(
      `Resend API error (${response.status})${errorText ? `: ${errorText}` : ""}`,
      { confirmed, cause: readError },
    );
  }

  const data = (await response.json()) as { id: string };
  return { id: data.id, provider: "resend", success: true };
}
