export interface SendEmailOptions {
  to: string;
  subject: string;
  html: string;
  text?: string;
  from?: string;
}

export interface EmailSendResult {
  id: string;
  provider: "mailpit" | "resend";
  success: boolean;
}
