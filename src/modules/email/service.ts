import { eq } from "drizzle-orm";
import { db } from "../../infrastructure/db/client";
import { orders, orderItems, orderAddresses, users } from "../../infrastructure/db/schema";
import { EmailSendResult, SendEmailOptions } from "./types";
import { sendMailpitEmail } from "./mailpit";
import { sendResendEmail } from "./resend";
import { renderOrderConfirmationEmail } from "./templates/order-confirmation";

export class EmailService {
  async send(options: SendEmailOptions): Promise<EmailSendResult> {
    const resendApiKey = process.env.RESEND_API_KEY;

    if (process.env.NODE_ENV === "production" && resendApiKey) {
      return sendResendEmail(options, resendApiKey);
    }

    return sendMailpitEmail(options);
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
    const addresses = await db.select().from(orderAddresses).where(eq(orderAddresses.orderId, order.id));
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
