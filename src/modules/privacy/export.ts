import { desc, eq, inArray, sql } from "drizzle-orm";
import { db, type Database } from "@/infrastructure/db/client";
import {
  bookings,
  deliverables,
  newsletterSubscribers,
  orderAddresses,
  orderItems,
  orders,
  payments,
  users,
} from "@/infrastructure/db/schema";
import { isSkippedDeliverable } from "@/modules/ai-deliverables/cost-controls";

/**
 * Data-subject access / portability export (ISS-163, LFPDPPP ARCO).
 *
 * One bundle for the signed-in user: profile, order snapshots (items,
 * addresses, payment summaries), bookings, deliverable metadata, newsletter
 * state, and the consent receipts the store can prove.
 *
 * Deliberately excluded: password/MFA secrets, sessions, provider payloads and
 * external payment ids, internal storage keys, staff-only notes (`collaborator_notes`),
 * and budget-skipped deliverable rows. Queries are scoped by the authenticated
 * user id; there is no caller-supplied user/tenant key to confuse.
 */

type UserRow = typeof users.$inferSelect;
type OrderRow = typeof orders.$inferSelect;
type OrderItemRow = typeof orderItems.$inferSelect;
type OrderAddressRow = typeof orderAddresses.$inferSelect;
type PaymentRow = typeof payments.$inferSelect;
type BookingRow = typeof bookings.$inferSelect;
type DeliverableRow = typeof deliverables.$inferSelect;
type NewsletterRow = typeof newsletterSubscribers.$inferSelect;

export interface AccountExportDocument {
  version: 1;
  generatedAt: string;
  profile: {
    id: string;
    email: string;
    role: string;
    mfaEnabled: boolean;
    createdAt: string;
    updatedAt: string;
  };
  orders: Array<{
    orderNumber: string;
    status: string;
    currency: string;
    totals: {
      subtotalInCents: number;
      taxInCents: number;
      shippingInCents: number;
      totalInCents: number;
    };
    consent: {
      privacyVersion: string | null;
      termsVersion: string | null;
      acceptedAt: string | null;
    };
    createdAt: string;
    updatedAt: string;
    items: Array<{
      productTitle: string;
      variantName: string;
      sku: string;
      quantity: number;
      unitPriceInCents: number;
      totalPriceInCents: number;
      options: OrderItemRow["optionsSnapshot"];
    }>;
    addresses: Array<{
      type: string;
      fullName: string;
      line1: string;
      line2: string | null;
      city: string;
      state: string;
      postalCode: string;
      country: string;
    }>;
    payments: Array<{
      provider: string;
      status: string;
      amountInCents: number;
      currency: string;
      createdAt: string;
    }>;
  }>;
  bookings: Array<{
    bookingNumber: string;
    status: string;
    scheduledStartAt: string;
    scheduledEndAt: string;
    durationMinutes: number;
    meetingProvider: string;
    meetingUrl: string | null;
    voiceOnlyUrl: string | null;
    customerName: string | null;
    customerEmail: string | null;
    customerNotes: string | null;
    cancelReason: string | null;
    createdAt: string;
    updatedAt: string;
  }>;
  deliverables: Array<{
    id: string;
    orderId: string;
    title: string;
    contentType: string;
    fileSize: number;
    createdAt: string;
  }>;
  newsletter: {
    email: string;
    status: string;
    consentVersion: string | null;
    subscribedAt: string | null;
    unsubscribedAt: string | null;
    createdAt: string;
  } | null;
  consentReceipts: Array<{
    kind: "order" | "newsletter";
    reference: string;
    privacyVersion?: string | null;
    termsVersion?: string | null;
    consentVersion?: string | null;
    acceptedAt?: string | null;
  }>;
}

export interface AccountExportRows {
  user: Pick<UserRow, "id" | "email" | "role" | "mfaEnabled" | "createdAt" | "updatedAt">;
  orders: Array<
    Pick<
      OrderRow,
      | "id"
      | "orderNumber"
      | "status"
      | "currency"
      | "subtotalInCents"
      | "taxInCents"
      | "shippingInCents"
      | "totalInCents"
      | "privacyVersion"
      | "termsVersion"
      | "consentAcceptedAt"
      | "createdAt"
      | "updatedAt"
    >
  >;
  items: Array<
    Pick<
      OrderItemRow,
      | "orderId"
      | "productTitle"
      | "variantName"
      | "sku"
      | "quantity"
      | "unitPriceInCents"
      | "totalPriceInCents"
      | "optionsSnapshot"
    >
  >;
  addresses: Array<
    Pick<
      OrderAddressRow,
      | "orderId"
      | "type"
      | "fullName"
      | "line1"
      | "line2"
      | "city"
      | "state"
      | "postalCode"
      | "country"
    >
  >;
  payments: Array<
    Pick<PaymentRow, "orderId" | "provider" | "status" | "amountInCents" | "currency" | "createdAt">
  >;
  bookings: Array<
    Pick<
      BookingRow,
      | "bookingNumber"
      | "status"
      | "scheduledStartAt"
      | "scheduledEndAt"
      | "durationMinutes"
      | "meetingProvider"
      | "meetingUrl"
      | "voiceOnlyUrl"
      | "customerName"
      | "customerEmail"
      | "customerNotes"
      | "cancelReason"
      | "createdAt"
      | "updatedAt"
    >
  >;
  deliverables: Array<
    Pick<
      DeliverableRow,
      "id" | "orderId" | "title" | "contentType" | "fileSize" | "metadata" | "createdAt"
    >
  >;
  newsletter: Pick<
    NewsletterRow,
    "email" | "status" | "consentVersion" | "subscribedAt" | "unsubscribedAt" | "createdAt"
  > | null;
}

function iso(value: Date | null | undefined): string | null {
  return value ? value.toISOString() : null;
}

/** Pure assembly step: no DB access, so the redaction rules are unit-testable. */
export function assembleAccountExport(
  rows: AccountExportRows,
  generatedAt: Date = new Date(),
): AccountExportDocument {
  const itemsByOrder = new Map<string, AccountExportRows["items"][number][]>();
  for (const item of rows.items) {
    const list = itemsByOrder.get(item.orderId) ?? [];
    list.push(item);
    itemsByOrder.set(item.orderId, list);
  }
  const addressesByOrder = new Map<string, AccountExportRows["addresses"][number][]>();
  for (const address of rows.addresses) {
    const list = addressesByOrder.get(address.orderId) ?? [];
    list.push(address);
    addressesByOrder.set(address.orderId, list);
  }
  const paymentsByOrder = new Map<string, AccountExportRows["payments"][number][]>();
  for (const payment of rows.payments) {
    const list = paymentsByOrder.get(payment.orderId) ?? [];
    list.push(payment);
    paymentsByOrder.set(payment.orderId, list);
  }

  const exportOrders = rows.orders.map((order) => ({
    orderNumber: order.orderNumber,
    status: order.status,
    currency: order.currency,
    totals: {
      subtotalInCents: order.subtotalInCents,
      taxInCents: order.taxInCents,
      shippingInCents: order.shippingInCents,
      totalInCents: order.totalInCents,
    },
    consent: {
      privacyVersion: order.privacyVersion ?? null,
      termsVersion: order.termsVersion ?? null,
      acceptedAt: iso(order.consentAcceptedAt),
    },
    createdAt: order.createdAt.toISOString(),
    updatedAt: order.updatedAt.toISOString(),
    items: (itemsByOrder.get(order.id) ?? []).map((item) => ({
      productTitle: item.productTitle,
      variantName: item.variantName,
      sku: item.sku,
      quantity: item.quantity,
      unitPriceInCents: item.unitPriceInCents,
      totalPriceInCents: item.totalPriceInCents,
      options: item.optionsSnapshot ?? [],
    })),
    addresses: (addressesByOrder.get(order.id) ?? []).map((address) => ({
      type: address.type,
      fullName: address.fullName,
      line1: address.line1,
      line2: address.line2 ?? null,
      city: address.city,
      state: address.state,
      postalCode: address.postalCode,
      country: address.country,
    })),
    payments: (paymentsByOrder.get(order.id) ?? []).map((payment) => ({
      provider: payment.provider,
      status: payment.status,
      amountInCents: payment.amountInCents,
      currency: payment.currency,
      createdAt: payment.createdAt.toISOString(),
    })),
  }));

  const consentReceipts: AccountExportDocument["consentReceipts"] = [];
  for (const order of rows.orders) {
    if (!order.privacyVersion && !order.termsVersion && !order.consentAcceptedAt) continue;
    consentReceipts.push({
      kind: "order",
      reference: order.orderNumber,
      privacyVersion: order.privacyVersion ?? null,
      termsVersion: order.termsVersion ?? null,
      acceptedAt: iso(order.consentAcceptedAt),
    });
  }
  if (rows.newsletter?.consentVersion && rows.newsletter.consentVersion !== "legacy") {
    consentReceipts.push({
      kind: "newsletter",
      reference: rows.newsletter.email,
      consentVersion: rows.newsletter.consentVersion,
    });
  }

  return {
    version: 1,
    generatedAt: generatedAt.toISOString(),
    profile: {
      id: rows.user.id,
      email: rows.user.email,
      role: rows.user.role,
      mfaEnabled: rows.user.mfaEnabled,
      createdAt: rows.user.createdAt.toISOString(),
      updatedAt: rows.user.updatedAt.toISOString(),
    },
    orders: exportOrders,
    bookings: rows.bookings.map((booking) => ({
      bookingNumber: booking.bookingNumber,
      status: booking.status,
      scheduledStartAt: booking.scheduledStartAt.toISOString(),
      scheduledEndAt: booking.scheduledEndAt.toISOString(),
      durationMinutes: booking.durationMinutes,
      meetingProvider: booking.meetingProvider,
      meetingUrl: booking.meetingUrl ?? null,
      voiceOnlyUrl: booking.voiceOnlyUrl ?? null,
      customerName: booking.customerName ?? null,
      customerEmail: booking.customerEmail ?? null,
      customerNotes: booking.customerNotes ?? null,
      cancelReason: booking.cancelReason ?? null,
      createdAt: booking.createdAt.toISOString(),
      updatedAt: booking.updatedAt.toISOString(),
    })),
    deliverables: rows.deliverables
      .filter((item) => !isSkippedDeliverable(item.metadata as Record<string, unknown>))
      .map((item) => ({
        id: item.id,
        orderId: item.orderId,
        title: item.title,
        contentType: item.contentType,
        fileSize: item.fileSize,
        createdAt: item.createdAt.toISOString(),
      })),
    newsletter: rows.newsletter
      ? {
          email: rows.newsletter.email,
          status: rows.newsletter.status,
          consentVersion: rows.newsletter.consentVersion ?? null,
          subscribedAt: iso(rows.newsletter.subscribedAt),
          unsubscribedAt: iso(rows.newsletter.unsubscribedAt),
          createdAt: rows.newsletter.createdAt.toISOString(),
        }
      : null,
    consentReceipts,
  };
}

/** Load one user's export rows. Scoped by `userId`; never accepts an email. */
export async function buildAccountExport(
  userId: string,
  connection: Database = db,
): Promise<AccountExportDocument | null> {
  const [user] = await connection.select().from(users).where(eq(users.id, userId)).limit(1);
  if (!user) return null;

  const orderRows = await connection
    .select()
    .from(orders)
    .where(eq(orders.userId, userId))
    .orderBy(desc(orders.createdAt));
  const orderIds = orderRows.map((order) => order.id);

  const itemRows =
    orderIds.length > 0
      ? await connection.select().from(orderItems).where(inArray(orderItems.orderId, orderIds))
      : [];
  const addressRows =
    orderIds.length > 0
      ? await connection
          .select()
          .from(orderAddresses)
          .where(inArray(orderAddresses.orderId, orderIds))
      : [];
  const paymentRows =
    orderIds.length > 0
      ? await connection.select().from(payments).where(inArray(payments.orderId, orderIds))
      : [];

  const bookingRows = await connection
    .select()
    .from(bookings)
    .where(eq(bookings.userId, userId))
    .orderBy(desc(bookings.scheduledStartAt));

  const deliverableRows = await connection
    .select()
    .from(deliverables)
    .where(eq(deliverables.userId, userId))
    .orderBy(desc(deliverables.createdAt));

  // Newsletter rows are keyed only by email. Include them only after the
  // account proved control of that address with a token (ISS-163); an
  // unverified registration must not reveal a subscriber's state.
  const [newsletter] = user.emailVerifiedAt
    ? await connection
        .select()
        .from(newsletterSubscribers)
        .where(sql`lower(${newsletterSubscribers.email}) = lower(${user.email})`)
        .limit(1)
    : [];

  return assembleAccountExport({
    user,
    orders: orderRows,
    items: itemRows,
    addresses: addressRows,
    payments: paymentRows,
    bookings: bookingRows,
    deliverables: deliverableRows,
    newsletter: newsletter ?? null,
  });
}
