/**
 * Newsletter welcome / confirmation email (ISS-127 Phase B step 5).
 *
 * The contract: a visible, signed unsubscribe link in the body and footer, and
 * **no** `List-Unsubscribe` headers. That is deliberate — the issue records the
 * visible link as the contract, and one-click headers are a later decision with
 * their own deliverability rules.
 *
 * When the deployment cannot sign a link (no `UNSUBSCRIBE_SECRET` in
 * production), the caller must not send this at all rather than send a welcome
 * email with no way out; `renderNewsletterWelcomeEmail` therefore requires a
 * URL instead of inventing one.
 */

export interface NewsletterWelcomeData {
  locale: string;
  /** Absolute signed unsubscribe URL; the caller builds it via buildUnsubscribeUrl. */
  unsubscribeUrl: string;
  /** Store display name, used in the greeting and the footer. */
  storeName?: string;
  /** Support address shown beside the unsubscribe link. */
  supportEmail?: string;
}

export interface RenderedEmail {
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

export function renderNewsletterWelcomeEmail(data: NewsletterWelcomeData): RenderedEmail {
  const store = data.storeName?.trim() || "Commerce Starter";
  const isSpanish = data.locale.toLowerCase().startsWith("es");
  const unsubscribeUrl = data.unsubscribeUrl;
  if (!/^https?:\/\//i.test(unsubscribeUrl)) {
    throw new Error("newsletter welcome email requires an absolute unsubscribe URL");
  }

  const subject = isSpanish
    ? `Suscripción confirmada — ${store}`
    : `Subscription confirmed — ${store}`;

  const copy = isSpanish
    ? {
        heading: "Ya estás en la lista",
        body: `Gracias por suscribirte a las novedades de ${store}. Recibirás lanzamientos de producto y actualizaciones de la tienda; nada de spam.`,
        outro: "Puedes darte de baja en cualquier momento con el enlace de abajo.",
        unsubscribe: "Darse de baja",
        unsubscribeHint: "Este enlace es válido durante 180 días. Si expira, respóndenos y lo resolvemos.",
        support: "¿Necesitas ayuda?",
      }
    : {
        heading: "You're on the list",
        body: `Thanks for subscribing to ${store} updates. You'll get product drops and store news — no spam.`,
        outro: "You can leave the list at any time with the link below.",
        unsubscribe: "Unsubscribe",
        unsubscribeHint: "This link is valid for 180 days. If it has expired, reply and we'll sort it out.",
        support: "Need help?",
      };

  const safeUrl = escapeHtml(unsubscribeUrl);
  const safeStore = escapeHtml(store);
  const supportLine = data.supportEmail
    ? `<p style="margin: 8px 0 0 0; font-size: 12px; color: #6b7280;">${copy.support} <a href="mailto:${escapeHtml(
        data.supportEmail,
      )}" style="color: #374151;">${escapeHtml(data.supportEmail)}</a></p>`
    : "";

  const html = `<!DOCTYPE html>
<html>
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${escapeHtml(subject)}</title>
  </head>
  <body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; background-color: #f3f4f6; margin: 0; padding: 32px 16px;">
    <div style="max-width: 600px; margin: 0 auto; background-color: #ffffff; border-radius: 12px; overflow: hidden; box-shadow: 0 1px 3px rgba(0,0,0,0.1);">
      <div style="padding: 32px; background-color: #0f172a; color: #ffffff;">
        <h1 style="margin: 0; font-size: 22px; font-weight: 700;">${safeStore}</h1>
      </div>
      <div style="padding: 32px;">
        <h2 style="margin: 0 0 16px 0; font-size: 18px; color: #111827;">${copy.heading}</h2>
        <p style="margin: 0 0 16px 0; font-size: 15px; line-height: 1.6; color: #374151;">${escapeHtml(
          copy.body,
        )}</p>
        <p style="margin: 0 0 8px 0; font-size: 14px; color: #6b7280;">${escapeHtml(copy.outro)}</p>
        <p style="margin: 0;">
          <a href="${safeUrl}" style="display: inline-block; padding: 10px 16px; border: 1px solid #d1d5db; border-radius: 8px; color: #111827; font-size: 14px; font-weight: 600; text-decoration: none;">${copy.unsubscribe}</a>
        </p>
        <p style="margin: 12px 0 0 0; font-size: 12px; color: #9ca3af;">${escapeHtml(copy.unsubscribeHint)}</p>
      </div>
      <div style="padding: 20px 32px; border-top: 1px solid #e5e7eb; background-color: #f9fafb;">
        <p style="margin: 0; font-size: 12px; color: #6b7280;">${safeStore} · <a href="${safeUrl}" style="color: #6b7280;">${copy.unsubscribe}</a></p>
        ${supportLine}
      </div>
    </div>
  </body>
</html>`;

  const text = [
    `${copy.heading} — ${store}`,
    "",
    copy.body,
    "",
    copy.outro,
    `${copy.unsubscribe}: ${unsubscribeUrl}`,
    copy.unsubscribeHint,
    ...(data.supportEmail ? [`${copy.support} ${data.supportEmail}`] : []),
  ].join("\n");

  return { subject, html, text };
}
