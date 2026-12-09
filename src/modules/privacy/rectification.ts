import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db, type Database } from "@/infrastructure/db/client";
import {
  adminAuditLog,
  bookings,
  orderAddresses,
  orders,
  privacyRequests,
} from "@/infrastructure/db/schema";
import { AddressSchema, type AddressInput } from "@/modules/orders/types";
import { isActivePrivacyRequestStatus, type PrivacyRequestRow } from "./requests";

/**
 * Staff-mediated rectification of contact data (ISS-163 / ADR-043 §4).
 *
 * The ARCO request is the record; this service applies the correction it
 * describes to an open order or booking. Financial snapshots, line items,
 * payments, totals, and booking schedule/status are never touched. Audit rows
 * carry ids and field names only — never the email, name, or address values.
 *
 * The target must match the request's identity reference: an account request
 * requires the record's `user_id`; an offline/guest request requires the
 * record's contact email to match the request's subject email. One request
 * records one correction; a second correction needs a new request.
 */

export const RECTIFIABLE_ORDER_STATUSES = [
  "pending_payment",
  "paid",
  "processing",
  "shipped",
] as const;

export const RECTIFIABLE_BOOKING_STATUSES = ["pending", "confirmed"] as const;

export type RectificationTargetType = "order" | "booking";

export type RectificationErrorCode =
  | "not_found"
  | "invalid_type"
  | "invalid_status"
  | "invalid_target"
  | "closed_record"
  | "invalid_fields"
  | "already_rectified"
  | "account_email_verification_required";

export class RectificationError extends Error {
  readonly code: RectificationErrorCode;

  constructor(code: RectificationErrorCode, message: string) {
    super(message);
    this.name = "RectificationError";
    this.code = code;
  }
}

export function isRectifiableOrderStatus(status: string): boolean {
  return (RECTIFIABLE_ORDER_STATUSES as readonly string[]).includes(status);
}

export function isRectifiableBookingStatus(status: string): boolean {
  return (RECTIFIABLE_BOOKING_STATUSES as readonly string[]).includes(status);
}

export type AddressType = "shipping" | "billing";

interface BaseInput {
  requestId: string;
  actorUserId: string;
  database?: Database;
  now?: Date;
}

export interface OrderRectificationInput extends BaseInput {
  targetType: "order";
  orderNumber: string;
  /** Only guest orders (`user_id IS NULL`) may correct the order email. */
  guestEmail?: string;
  address?: { type: AddressType; address: AddressInput };
}

export interface BookingRectificationInput extends BaseInput {
  targetType: "booking";
  bookingNumber: string;
  customerName?: string | null;
  customerEmail?: string | null;
}

export type ApplyRectificationInput = OrderRectificationInput | BookingRectificationInput;

function invalidFields(message: string): never {
  throw new RectificationError("invalid_fields", message);
}

function invalidTarget(message: string): never {
  throw new RectificationError("invalid_target", message);
}

function normalizeEmail(value: string): string {
  const email = value.trim().toLowerCase();
  if (!z.string().email().max(255).safeParse(email).success) {
    invalidFields("A valid contact email is required");
  }
  return email;
}

function normalizeName(value: string): string | null {
  const name = value.trim();
  if (name.length > 255) invalidFields("The contact name is too long");
  return name.length > 0 ? name : null;
}

function parseAddress(address: AddressInput): AddressInput {
  const parsed = AddressSchema.safeParse(address);
  if (!parsed.success) invalidFields("The corrected address is invalid");
  return parsed.data;
}

function sameEmail(left: string | null, right: string): boolean {
  return left !== null && left.trim().toLowerCase() === right.trim().toLowerCase();
}

export interface RectificationResult {
  request: PrivacyRequestRow;
  targetType: RectificationTargetType;
  targetId: string;
  fields: string[];
}

/** Applies one correction and links it to the ARCO request in one transaction. */
export async function applyContactRectification(
  input: ApplyRectificationInput,
): Promise<RectificationResult> {
  const database = input.database ?? db;
  const now = input.now ?? new Date();

  return database.transaction(async (tx) => {
    const [request] = await tx
      .select()
      .from(privacyRequests)
      .where(eq(privacyRequests.id, input.requestId))
      .limit(1)
      .for("update");
    if (!request) {
      throw new RectificationError("not_found", "Privacy request not found");
    }
    if (request.type !== "rectification") {
      throw new RectificationError("invalid_type", "This request is not a rectification request");
    }
    if (!isActivePrivacyRequestStatus(request.status)) {
      throw new RectificationError("invalid_status", "This request is already closed");
    }
    if (request.rectifiedAt || request.rectificationTargetId) {
      throw new RectificationError(
        "already_rectified",
        "This request already records a correction; create a new request for another correction",
      );
    }

    const fields: string[] = [];
    let targetId: string;

    if (input.targetType === "order") {
      const orderNumber = input.orderNumber.trim();
      if (!orderNumber) invalidFields("An order number is required");
      const [order] = await tx
        .select()
        .from(orders)
        .where(eq(orders.orderNumber, orderNumber))
        .limit(1)
        .for("update");
      if (!order) invalidTarget("Order not found");
      if (request.userId !== null) {
        if (order.userId !== request.userId) {
          invalidTarget("Order does not belong to the request's account");
        }
      } else if (!sameEmail(order.guestEmail, request.subjectEmail)) {
        invalidTarget("Order contact email does not match the request");
      }
      if (!isRectifiableOrderStatus(order.status)) {
        throw new RectificationError(
          "closed_record",
          "Contact data can only be corrected on an open order",
        );
      }

      const orderUpdate: Partial<typeof orders.$inferInsert> = {};
      if (input.guestEmail !== undefined) {
        if (order.userId !== null) {
          throw new RectificationError(
            "account_email_verification_required",
            "Account emails change only through the verified email flow",
          );
        }
        const next = normalizeEmail(input.guestEmail);
        if (next !== order.guestEmail) {
          orderUpdate.guestEmail = next;
          fields.push("guest_email");
        }
      }

      if (input.address) {
        const address = parseAddress(input.address.address);
        const [existing] = await tx
          .select()
          .from(orderAddresses)
          .where(
            and(eq(orderAddresses.orderId, order.id), eq(orderAddresses.type, input.address.type)),
          )
          .limit(1)
          .for("update");
        if (!existing) invalidTarget("Order address not found");

        const addressUpdate: Partial<typeof orderAddresses.$inferInsert> = {};
        const addressFields: Array<keyof AddressInput> = [
          "fullName",
          "line1",
          "city",
          "state",
          "postalCode",
          "country",
        ];
        for (const key of addressFields) {
          if (address[key] !== existing[key]) {
            addressUpdate[key] = address[key];
            fields.push(`address.${input.address.type}.${key}`);
          }
        }
        // `line2` is optional: only a provided value changes it, so submitting
        // the required fields without touching line 2 preserves the old unit.
        if (address.line2 !== undefined && (address.line2 || null) !== existing.line2) {
          addressUpdate.line2 = address.line2 || null;
          fields.push(`address.${input.address.type}.line2`);
        }
        if (Object.keys(addressUpdate).length > 0) {
          await tx
            .update(orderAddresses)
            .set(addressUpdate)
            .where(eq(orderAddresses.id, existing.id));
        }
      }

      if (fields.length === 0) invalidFields("Provide a corrected email or address");

      if (Object.keys(orderUpdate).length > 0) {
        await tx
          .update(orders)
          .set({ ...orderUpdate, updatedAt: now })
          .where(eq(orders.id, order.id));
      }
      targetId = order.id;
    } else {
      const bookingNumber = input.bookingNumber.trim();
      if (!bookingNumber) invalidFields("A booking number is required");
      const [booking] = await tx
        .select()
        .from(bookings)
        .where(eq(bookings.bookingNumber, bookingNumber))
        .limit(1)
        .for("update");
      if (!booking) invalidTarget("Booking not found");
      if (request.userId !== null) {
        if (booking.userId !== request.userId) {
          invalidTarget("Booking does not belong to the request's account");
        }
      } else if (!sameEmail(booking.customerEmail, request.subjectEmail)) {
        invalidTarget("Booking contact email does not match the request");
      }
      if (!isRectifiableBookingStatus(booking.status)) {
        throw new RectificationError(
          "closed_record",
          "Contact data can only be corrected on an open booking",
        );
      }

      const bookingUpdate: Partial<typeof bookings.$inferInsert> = {};
      if (input.customerName !== undefined) {
        const next = normalizeName(input.customerName ?? "");
        if (next !== booking.customerName) {
          bookingUpdate.customerName = next;
          fields.push("customer_name");
        }
      }
      if (input.customerEmail !== undefined) {
        const next = input.customerEmail === null ? null : normalizeEmail(input.customerEmail);
        if (next !== booking.customerEmail) {
          bookingUpdate.customerEmail = next;
          fields.push("customer_email");
        }
      }
      if (fields.length === 0) invalidFields("Provide a corrected name or email");

      await tx
        .update(bookings)
        .set({ ...bookingUpdate, updatedAt: now })
        .where(eq(bookings.id, booking.id));
      targetId = booking.id;
    }

    const uniqueFields = [...new Set(fields)];
    const [updated] = await tx
      .update(privacyRequests)
      .set({
        rectificationTargetType: input.targetType,
        rectificationTargetId: targetId,
        rectificationFields: uniqueFields,
        rectifiedAt: now,
        handledByUserId: request.handledByUserId ?? input.actorUserId,
        updatedAt: now,
      })
      .where(eq(privacyRequests.id, request.id))
      .returning();
    if (!updated) throw new Error("Failed to update privacy request");

    await tx.insert(adminAuditLog).values([
      {
        actorUserId: input.actorUserId,
        action: "privacy.rectification_applied",
        entityType: "privacy_request",
        entityId: request.id,
        before: null,
        after: { targetType: input.targetType, targetId, fields: uniqueFields },
      },
      {
        actorUserId: input.actorUserId,
        action: "privacy.contact_rectified",
        entityType: input.targetType,
        entityId: targetId,
        before: null,
        after: { privacyRequestId: request.id, fields: uniqueFields },
      },
    ]);

    return {
      request: updated,
      targetType: input.targetType,
      targetId,
      fields: uniqueFields,
    };
  });
}
