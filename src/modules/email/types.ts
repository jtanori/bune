export interface SendEmailOptions {
  to: string;
  subject: string;
  html: string;
  text?: string;
  from?: string;
  /** Provider idempotency token for a single durable attempt, when supported. */
  idempotencyKey?: string;
  /**
   * Sets `Reply-To`. Contact notifications use it so staff can answer a visitor
   * directly while the message itself is still sent from — and authorised by —
   * the store domain (ISS-167, STOREFRONT-AUDIT F-S02). Never use it to move a
   * visitor address into `from`.
   */
  replyTo?: string;
}

export interface EmailSendResult {
  id: string;
  provider: "mailpit" | "resend";
  success: boolean;
}
