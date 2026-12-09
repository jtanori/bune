import "server-only";
import { brandConfig } from "@/config/brand";
import { absoluteUrl } from "@/modules/seo/site-url";
import { emailService } from "@/modules/email/service";
import { renderNewsletterWelcomeEmail } from "@/modules/email/templates/newsletter-welcome";
import { buildUnsubscribeUrl } from "./unsubscribe-token";

/**
 * Welcome email for a new subscriber (ISS-127 Phase B step 5).
 *
 * The visible signed unsubscribe link is the contract, so this function refuses
 * to send without one: if the deployment has no `UNSUBSCRIBE_SECRET`, the send
 * is skipped and reported as `no_secret` rather than mailing a new subscriber a
 * message with no way out.
 *
 * The caller (the subscribe service, after the row is committed) treats the
 * result as best-effort: a failed welcome email must not fail a subscription
 * that is already stored.
 */

export type NewsletterWelcomeOutcome = "sent" | "no_secret" | "failed";

export async function sendNewsletterWelcomeEmail(input: {
  email: string;
  locale: string;
  consentVersion: string;
  now?: number;
}): Promise<NewsletterWelcomeOutcome> {
  const unsubscribeUrl = buildUnsubscribeUrl({
    baseUrl: absoluteUrl("/"),
    locale: input.locale,
    email: input.email,
    consentVersion: input.consentVersion,
    issuedAt: input.now ? Math.floor(input.now / 1000) : undefined,
  });

  // No secret in production means no working opt-out link. Do not send.
  if (!unsubscribeUrl) return "no_secret";

  const rendered = renderNewsletterWelcomeEmail({
    locale: input.locale,
    unsubscribeUrl,
    storeName: brandConfig.name,
    supportEmail: process.env.CONTACT_EMAIL || brandConfig.email,
  });

  try {
    await emailService.send({
      to: input.email,
      subject: rendered.subject,
      html: rendered.html,
      text: rendered.text,
      replyTo: process.env.CONTACT_EMAIL || brandConfig.email,
    });
    return "sent";
  } catch {
    return "failed";
  }
}
