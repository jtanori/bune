import { EmailSendResult, SendEmailOptions } from "./types";

export async function sendMailpitEmail(options: SendEmailOptions): Promise<EmailSendResult> {
  const mailpitUrl = process.env.MAILPIT_URL || "http://localhost:8026";
  // The sender address is an admin setting (ADR-034); the service resolves it
  // and passes it in. Reading EMAIL_FROM here would bypass the database
  // override and make the admin field silently inert.
  const fromEmail = options.from || "orders@commerce.local";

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

export async function getMailpitMessages(limit?: number) {
  const mailpitUrl = process.env.MAILPIT_URL || "http://localhost:8026";
  const query = limit ? `?limit=${encodeURIComponent(limit)}` : "";
  const res = await fetch(`${mailpitUrl}/api/v1/messages${query}`);
  if (!res.ok) return { total: 0, messages: [] };
  return (await res.json()) as {
    total: number;
    messages: Array<{ ID: string; Subject: string; To: Array<{ Address: string }> }>;
  };
}

/**
 * Fetches one message's full body from Mailpit (the list endpoint above
 * returns summaries only). Used by integration tests to assert delivered
 * content (ISS-103 booking lifecycle emails).
 */
export async function getMailpitMessage(id: string) {
  const mailpitUrl = process.env.MAILPIT_URL || "http://localhost:8026";
  const res = await fetch(`${mailpitUrl}/api/v1/message/${encodeURIComponent(id)}`);
  if (!res.ok) return null;
  return (await res.json()) as {
    ID: string;
    Subject: string;
    Text?: string;
    HTML?: string;
  };
}
