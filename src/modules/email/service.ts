import { eq } from "drizzle-orm";
import { db } from "../../infrastructure/db/client";
import { orders, orderItems, orderAddresses, users } from "../../infrastructure/db/schema";
import { EmailSendResult, SendEmailOptions } from "./types";
import { sendMailpitEmail } from "./mailpit";
import { sendResendEmail } from "./resend";
import { deliver, resolveEmailTransport } from "./transport";
import { EmailDeliveryError } from "./errors";
import { renderOrderConfirmationEmail } from "./templates/order-confirmation";
import { getSetting } from "@/modules/settings/service";

/**
 * Deployment-wide Reply-To default (ISS-127). Contact notifications pass their
 * own value and are unaffected; this only fills the gap for transactional mail
 * where a customer reply should reach the store rather than a no-reply mailbox.
 */
function defaultReplyTo(): string | undefined {
  const configured = process.env.EMAIL_REPLY_TO?.trim();
  return configured && configured.length > 0 ? configured : undefined;
}

export class EmailService {
  /**
   * Sends one email.
   *
   * The sender address is resolved from the admin configuration (ADR-034), not
   * from the environment: it is an operator-editable setting, so reading
   * EMAIL_FROM directly would make the admin field inert. A read failure falls
   * back to the transport default rather than blocking mail.
   */
  async send(options: SendEmailOptions): Promise<EmailSendResult> {
    const from = options.from ?? (await this.resolveFromAddress());
    // ISS-127: an explicit `replyTo` always wins (contact notifications set the
    // visitor's address); otherwise `EMAIL_REPLY_TO` supplies a store default so
    // a transactional message can be answered without guessing.
    const replyTo = options.replyTo ?? defaultReplyTo();
    const resolved: SendEmailOptions = { ...options, from, ...(replyTo ? { replyTo } : {}) };

    // ISS-211 / G-S04: selection is explicit and shared with the release gate.
    // The old logic sent to Mailpit whenever production lacked a Resend key,
    // while `check-env-contract` blocked such a deploy for an unrelated reason —
    // so the gate and the runtime disagreed about what production does.
    const decision = resolveEmailTransport();
    if (!decision.transport) {
      throw new EmailDeliveryError(`Email cannot be delivered: ${decision.detail}`, {
        confirmed: true,
      });
    }

    return deliver(decision.transport, resolved, {
      resendApiKey: process.env.RESEND_API_KEY,
      sendMailpit: sendMailpitEmail,
      sendResend: sendResendEmail,
    });
  }

  private async resolveFromAddress(): Promise<string | undefined> {
    try {
      const configured = await getSetting<string>("email.fromAddress");
      return typeof configured === "string" && configured.trim().length > 0
        ? configured
        : undefined;
    } catch {
      // Configuration is a nicety here; an outage must not stop transactional mail.
      return undefined;
    }
  }

  async sendOrderConfirmation(orderId: string): Promise<EmailSendResult | null> {
    const [order] = await db.select().from(orders).where(eq(orders.id, orderId)).limit(1);
    if (!order) return null;

    let customerEmail = order.guestEmail;
    if (!customerEmail && order.userId) {
      const [user] = await db.select().from(users).where(eq(users.id, order.userId)).limit(1);
      customerEmail = user?.email ?? null;
    }

    if (!customerEmail) return null;

    const items = await db.select().from(orderItems).where(eq(orderItems.orderId, order.id));
    const addresses = await db
      .select()
      .from(orderAddresses)
      .where(eq(orderAddresses.orderId, order.id));
    const shippingAddress = addresses.find((a) => a.type === "shipping") ?? null;

    const template = renderOrderConfirmationEmail({
      orderNumber: order.orderNumber,
      customerEmail,
      currency: order.currency,
      subtotalInCents: order.subtotalInCents,
      taxInCents: order.taxInCents,
      shippingInCents: order.shippingInCents,
      totalInCents: order.totalInCents,
      items,
      shippingAddress,
    });

    return this.send({
      to: customerEmail,
      subject: template.subject,
      html: template.html,
      text: template.text,
    });
  }
}

export const emailService = new EmailService();
