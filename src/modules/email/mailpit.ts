import { EmailSendResult, SendEmailOptions } from "./types";

export async function sendMailpitEmail(options: SendEmailOptions): Promise<EmailSendResult> {
  const mailpitUrl = process.env.MAILPIT_URL || "http://localhost:8026";
  const fromEmail = options.from || process.env.EMAIL_FROM || "orders@commerce.local";

  const payload = {
    From: { Email: fromEmail, Name: "Commerce Starter" },
    To: [{ Email: options.to, Name: options.to }],
    Subject: options.subject,
    HTML: options.html,
    Text: options.text || options.html.replace(/<[^>]*>?/gm, ""),
  };

  const response = await fetch(`${mailpitUrl}/api/v1/send`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`Mailpit HTTP send error (${response.status}): ${errorText}`);
  }

  const data = (await response.json()) as { ID: string };
  return { id: data.ID, provider: "mailpit", success: true };
}

export async function getMailpitMessages() {
  const mailpitUrl = process.env.MAILPIT_URL || "http://localhost:8026";
  const res = await fetch(`${mailpitUrl}/api/v1/messages`);
  if (!res.ok) return { total: 0, messages: [] };
  return (await res.json()) as {
    total: number;
    messages: Array<{ ID: string; Subject: string; To: Array<{ Address: string }> }>;
  };
}
