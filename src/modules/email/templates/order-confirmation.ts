import { formatMoney } from "../../pricing/calculator";
import { CurrencyCode } from "../../pricing/types";

export interface OrderConfirmationData {
  orderNumber: string;
  customerEmail: string;
  currency: string;
  subtotalInCents: number;
  taxInCents: number;
  shippingInCents: number;
  totalInCents: number;
  items: Array<{
    productTitle: string;
    variantName: string;
    quantity: number;
    unitPriceInCents: number;
    totalPriceInCents: number;
    /** Frozen purchase-time customizations (ISS-115), when present. */
    optionsSnapshot?: Array<{
      optionName: string;
      valueLabel?: string;
      text?: string;
      priceDeltaInCents: number;
    }>;
  }>;
  shippingAddress?: {
    fullName: string;
    line1: string;
    city: string;
    state: string;
    postalCode: string;
    country: string;
  } | null;
}

export function renderOrderConfirmationEmail(data: OrderConfirmationData): {
  subject: string;
  html: string;
  text: string;
} {
  const currency = data.currency as CurrencyCode;
  const subject = `Your Order Receipt [${data.orderNumber}]`;

  const itemRowsHtml = data.items
    .map((item) => {
      const optionsHtml = (item.optionsSnapshot ?? [])
        .map(
          (option) =>
            `<div style="font-size: 12px; color: #6b7280;">${option.optionName}: ${
              option.text ?? option.valueLabel ?? ""
            }${option.priceDeltaInCents > 0 ? ` (+${formatMoney(option.priceDeltaInCents, currency)})` : ""}</div>`
        )
        .join("");
      return `
      <tr>
        <td style="padding: 12px 0; border-bottom: 1px solid #e5e7eb;">
          <div style="font-weight: 600; color: #111827;">${item.productTitle}</div>
          <div style="font-size: 13px; color: #6b7280;">${item.variantName} × ${item.quantity}</div>
          ${optionsHtml}
        </td>
        <td style="padding: 12px 0; border-bottom: 1px solid #e5e7eb; text-align: right; font-weight: 600; color: #111827;">
          ${formatMoney(item.totalPriceInCents, currency)}
        </td>
      </tr>`;
    })
    .join("");

  const addressHtml = data.shippingAddress
    ? `
    <div style="margin-top: 24px; padding: 16px; background-color: #f9fafb; border-radius: 8px;">
      <h3 style="margin: 0 0 8px 0; font-size: 14px; text-transform: uppercase; letter-spacing: 0.05em; color: #6b7280;">Shipping To</h3>
      <p style="margin: 0; color: #111827; font-size: 14px; line-height: 1.5;">
        ${data.shippingAddress.fullName}<br />
        ${data.shippingAddress.line1}<br />
        ${data.shippingAddress.city}, ${data.shippingAddress.state} ${data.shippingAddress.postalCode}<br />
        ${data.shippingAddress.country}
      </p>
    </div>`
    : "";

  const html = `
<!DOCTYPE html>
<html>
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${subject}</title>
  </head>
  <body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; background-color: #f3f4f6; margin: 0; padding: 32px 16px;">
    <div style="max-width: 600px; margin: 0 auto; background-color: #ffffff; border-radius: 12px; overflow: hidden; box-shadow: 0 1px 3px rgba(0,0,0,0.1);">
      <div style="padding: 32px; background-color: #0f172a; color: #ffffff;">
        <h1 style="margin: 0; font-size: 24px; font-weight: 700;">Commerce Starter</h1>
        <p style="margin: 8px 0 0 0; color: #94a3b8; font-size: 14px;">Order confirmed: ${data.orderNumber}</p>
      </div>

      <div style="padding: 32px;">
        <p style="margin: 0 0 24px 0; font-size: 16px; color: #374151;">
          Thank you for your order! We have received your payment and are preparing your items.
        </p>

        <table style="width: 100%; border-collapse: collapse; margin-bottom: 24px;">
          <thead>
            <tr>
              <th style="text-align: left; padding-bottom: 8px; border-bottom: 2px solid #e5e7eb; font-size: 12px; text-transform: uppercase; color: #6b7280;">Item</th>
              <th style="text-align: right; padding-bottom: 8px; border-bottom: 2px solid #e5e7eb; font-size: 12px; text-transform: uppercase; color: #6b7280;">Total</th>
            </tr>
          </thead>
          <tbody>
            ${itemRowsHtml}
          </tbody>
        </table>

        <div style="margin-left: auto; width: 240px;">
          <div style="display: flex; justify-content: space-between; padding: 4px 0; color: #6b7280; font-size: 14px;">
            <span>Subtotal:</span>
            <span>${formatMoney(data.subtotalInCents, currency)}</span>
          </div>
          <div style="display: flex; justify-content: space-between; padding: 4px 0; color: #6b7280; font-size: 14px;">
            <span>Shipping:</span>
            <span>${formatMoney(data.shippingInCents, currency)}</span>
          </div>
          <div style="display: flex; justify-content: space-between; padding: 4px 0; color: #6b7280; font-size: 14px;">
            <span>Tax:</span>
            <span>${formatMoney(data.taxInCents, currency)}</span>
          </div>
          <div style="display: flex; justify-content: space-between; padding: 8px 0; border-top: 2px solid #e5e7eb; margin-top: 8px; font-weight: 700; color: #111827; font-size: 16px;">
            <span>Total:</span>
            <span>${formatMoney(data.totalInCents, currency)}</span>
          </div>
        </div>

        ${addressHtml}
      </div>
    </div>
  </body>
</html>`;

  const textItems = data.items
    .map((item) => {
      const optionLines = (item.optionsSnapshot ?? [])
        .map(
          (option) =>
            `  ${option.optionName}: ${option.text ?? option.valueLabel ?? ""}${
              option.priceDeltaInCents > 0
                ? ` (+${formatMoney(option.priceDeltaInCents, currency)})`
                : ""
            }`
        )
        .join("\n");
      return `- ${item.productTitle} (${item.variantName}) × ${item.quantity} = ${formatMoney(item.totalPriceInCents, currency)}${
        optionLines ? `\n${optionLines}` : ""
      }`;
    })
    .join("\n");

  const text = `Order Confirmation: ${data.orderNumber}
Thank you for your order!

Items:
${textItems}

Subtotal: ${formatMoney(data.subtotalInCents, currency)}
Shipping: ${formatMoney(data.shippingInCents, currency)}
Tax: ${formatMoney(data.taxInCents, currency)}
Total: ${formatMoney(data.totalInCents, currency)}
`;

  return { subject, html, text };
}
