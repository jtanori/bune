/**
 * Email verification / change link (ISS-163 / ADR-043).
 *
 * The raw token exists only in this link. The template requires an absolute URL
 * and escapes every interpolated value; it never echoes the token into a subject
 * or a log.
 */

export interface EmailVerificationEmailData {
  locale: string;
  url: string;
  purpose: "verify" | "change_email";
  storeName?: string;
}

export interface RenderedVerificationEmail {
  subject: string;
  html: string;
  text: string;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function renderEmailVerificationEmail(
  data: EmailVerificationEmailData,
): RenderedVerificationEmail {
  if (!/^https?:\/\//i.test(data.url)) {
    throw new Error("email verification requires an absolute URL");
  }
  const store = data.storeName?.trim() || "Commerce Starter";
  const spanish = data.locale.toLowerCase().startsWith("es");
  const changing = data.purpose === "change_email";

  const subject = changing
    ? spanish
      ? `Confirma tu nuevo correo — ${store}`
      : `Confirm your new email — ${store}`
    : spanish
      ? `Verifica tu correo — ${store}`
      : `Verify your email — ${store}`;

  const copy = spanish
    ? {
        heading: changing ? "Confirma tu nuevo correo" : "Verifica tu correo",
        body: changing
          ? `Solicitaste cambiar el correo de tu cuenta en ${store}. Confirma la dirección con el botón de abajo.`
          : `Confirma que este correo pertenece a tu cuenta de ${store}.`,
        action: changing ? "Confirmar nuevo correo" : "Verificar correo",
        expiry: "El enlace vence en 24 horas y solo puede usarse una vez.",
        ignore: "Si no lo solicitaste, ignora este mensaje; no se hará ningún cambio.",
      }
    : {
        heading: changing ? "Confirm your new email" : "Verify your email",
        body: changing
          ? `You asked to change the email on your ${store} account. Confirm the new address with the button below.`
          : `Confirm that this address belongs to your ${store} account.`,
        action: changing ? "Confirm new email" : "Verify email",
        expiry: "This link expires in 24 hours and can be used once.",
        ignore: "If you did not request this, ignore this message; nothing will change.",
      };

  const safeUrl = escapeHtml(data.url);
  const safeStore = escapeHtml(store);
  const html = `<!DOCTYPE html>
<html>
  <head><meta charset="utf-8" /></head>
  <body style="font-family: system-ui, sans-serif; color: #111827; line-height: 1.5;">
    <h1 style="font-size: 20px;">${copy.heading}</h1>
    <p>${copy.body}</p>
    <p style="margin: 24px 0;">
      <a href="${safeUrl}" style="display:inline-block;background:#111827;color:#ffffff;padding:10px 16px;border-radius:6px;text-decoration:none;">${copy.action}</a>
    </p>
    <p style="font-size: 12px; color: #6b7280;">${copy.expiry}</p>
    <p style="font-size: 12px; color: #6b7280;">${copy.ignore}</p>
    <p style="font-size: 12px; color: #6b7280;">${safeStore}</p>
  </body>
</html>`;

  const text = `${copy.heading}\n\n${copy.body}\n\n${copy.action}: ${data.url}\n\n${copy.expiry}\n${copy.ignore}\n\n${store}`;

  return { subject, html, text };
}
