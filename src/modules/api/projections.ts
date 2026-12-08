import type { bookings, orders } from "@/infrastructure/db/schema";
import type { catalogService } from "@/modules/catalog/service";
import type { orderService } from "@/modules/orders/service";
import type { CartSummary } from "@/modules/cart/types";
import type { DeliverableRecord } from "@/modules/deliverables/types";
import type { OperationalAssignedOrder } from "@/modules/collaborators/service";
import { productImageUrl } from "@/modules/catalog/image-upload";

type ProductListRow = Awaited<ReturnType<typeof catalogService.listProducts>>[number];
type ProductDetailRow = NonNullable<Awaited<ReturnType<typeof catalogService.getProductBySlug>>>;
type OrderDetailRow = NonNullable<Awaited<ReturnType<typeof orderService.getOrderByNumber>>>;
type OrderListRow = typeof orders.$inferSelect;
type BookingRow = typeof bookings.$inferSelect;

export interface MoneyProjection {
  includeMoney: boolean;
}

function iso(value: Date | string | null | undefined): string | null {
  if (!value) return null;
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

export function toProductSummary(product: ProductListRow | ProductDetailRow) {
  return {
    id: product.id,
    slug: product.slug,
    title: product.title,
    description: product.description,
    productType: product.productType,
    attributes: product.attributes ?? {},
    category: product.category
      ? { id: product.category.id, name: product.category.name, slug: product.category.slug }
      : null,
    images: (product.images ?? []).map((image) => ({
      id: image.id,
      url: productImageUrl(product.id, image.id, image.url),
      altText: image.altText,
      sortOrder: image.sortOrder,
    })),
    variants: (product.variants ?? []).map((variant) => ({
      id: variant.id,
      name: variant.name,
      sku: variant.sku,
      priceInCents: variant.priceInCents,
      // ISS-113: display-only "was" price. Never an offer/charge price.
      compareAtPriceInCents: variant.compareAtPriceInCents,
      currency: variant.currency,
      options: variant.options ?? {},
      isActive: variant.isActive,
      weightGrams: variant.weightGrams,
      dimensionsJson: variant.dimensionsJson,
      availableStock: variant.inventoryLevel?.availableStock ?? 0,
      totalStock: variant.inventoryLevel?.totalStock ?? 0,
      reservedStock: variant.inventoryLevel?.reservedStock ?? 0,
    })),
  };
}

export function toProductDetail(product: ProductDetailRow) {
  return {
    ...toProductSummary(product),
    options: (product.options ?? []).map((option) => ({
      id: option.id,
      name: option.name,
      type: option.type,
      required: option.required,
      sortOrder: option.sortOrder,
      values: (option.values ?? []).map((value) => ({
        id: value.id,
        value: value.value,
        priceDeltaInCents: value.priceDeltaInCents,
        sortOrder: value.sortOrder,
      })),
    })),
  };
}

export function toCartResponse(cart: CartSummary) {
  return {
    cartId: cart.id,
    userId: cart.userId,
    currency: cart.currency,
    itemCount: cart.itemCount,
    subtotalInCents: cart.subtotalInCents,
    items: cart.items.map((item) => ({
      id: item.id,
      variantId: item.variantId,
      quantity: item.quantity,
      productTitle: item.productTitle,
      variantName: item.variantName,
      sku: item.sku,
      unitPriceInCents: item.unitPriceInCents,
      optionsDeltaInCents: item.optionsDeltaInCents,
      totalPriceInCents: item.totalPriceInCents,
      currency: item.currency,
      availableStock: item.availableStock,
      selectedOptions: item.selectedOptions,
    })),
  };
}

export function toOrderSummary(order: OrderListRow, options: MoneyProjection) {
  return {
    orderNumber: order.orderNumber,
    status: order.status,
    currency: order.currency,
    customerEmail: order.guestEmail,
    assignedToUserId: order.assignedToUserId,
    createdAt: iso(order.createdAt),
    updatedAt: iso(order.updatedAt),
    ...(options.includeMoney
      ? {
          subtotalInCents: order.subtotalInCents,
          taxInCents: order.taxInCents,
          shippingInCents: order.shippingInCents,
          totalInCents: order.totalInCents,
        }
      : {}),
  };
}

export function toOrderDetail(
  order: OrderDetailRow,
  options: MoneyProjection & { includeCustomerEmail?: boolean },
) {
  return {
    orderNumber: order.orderNumber,
    status: order.status,
    currency: order.currency,
    ...(options.includeCustomerEmail === false ? {} : { customerEmail: order.guestEmail }),
    assignedToUserId: order.assignedToUserId,
    createdAt: iso(order.createdAt),
    updatedAt: iso(order.updatedAt),
    ...(options.includeMoney
      ? {
          subtotalInCents: order.subtotalInCents,
          taxInCents: order.taxInCents,
          shippingInCents: order.shippingInCents,
          totalInCents: order.totalInCents,
        }
      : {}),
    items: order.items.map((item) => ({
      id: item.id,
      productTitle: item.productTitle,
      variantName: item.variantName,
      sku: item.sku,
      quantity: item.quantity,
      optionsSnapshot: item.optionsSnapshot ?? [],
      ...(options.includeMoney
        ? {
            unitPriceInCents: item.unitPriceInCents,
            totalPriceInCents: item.totalPriceInCents,
          }
        : {}),
    })),
    addresses: order.addresses.map((address) => ({
      type: address.type,
      fullName: address.fullName,
      line1: address.line1,
      line2: address.line2,
      city: address.city,
      state: address.state,
      postalCode: address.postalCode,
      country: address.country,
    })),
    payments: order.payments.map((payment) => ({
      provider: payment.provider,
      status: payment.status,
      currency: payment.currency,
      createdAt: iso(payment.createdAt),
      // Provider payloads can contain client secrets / redirect URLs. Never
      // expose them through the API.
      ...(options.includeMoney ? { amountInCents: payment.amountInCents } : {}),
    })),
  };
}

export function toCollaboratorOrderResponse(order: OperationalAssignedOrder) {
  return {
    orderNumber: order.orderNumber,
    status: order.status,
    assignedToUserId: order.assignedToUserId,
    createdAt: iso(order.createdAt),
    customerName: order.customerName,
    shippingCity: order.shippingCity,
    shippingCountry: order.shippingCountry,
    items: order.items.map((item) => ({
      id: item.id,
      productTitle: item.productTitle,
      variantName: item.variantName,
      sku: item.sku,
      quantity: item.quantity,
    })),
  };
}

export function toBookingResponse(booking: BookingRow) {
  return {
    bookingNumber: booking.bookingNumber,
    status: booking.status,
    scheduledStartAt: iso(booking.scheduledStartAt),
    scheduledEndAt: iso(booking.scheduledEndAt),
    durationMinutes: booking.durationMinutes,
    meetingProvider: booking.meetingProvider,
    meetingUrl: booking.meetingUrl,
    voiceOnlyUrl: booking.voiceOnlyUrl,
    customerNotes: booking.customerNotes,
    collaboratorNotes: booking.collaboratorNotes,
    cancelledBy: booking.cancelledBy,
    cancelReason: booking.cancelReason,
    createdAt: iso(booking.createdAt),
    updatedAt: iso(booking.updatedAt),
  };
}

export function toAdminSessionResponse(booking: BookingRow) {
  return {
    ...toBookingResponse(booking),
    id: booking.id,
    userId: booking.userId,
    collaboratorId: booking.collaboratorId,
    variantId: booking.variantId,
    orderId: booking.orderId,
    customerEmail: booking.customerEmail,
    customerName: booking.customerName,
  };
}

export function toDeliverableResponse(deliverable: DeliverableRecord) {
  return {
    id: deliverable.id,
    orderId: deliverable.orderId,
    title: deliverable.title,
    contentType: deliverable.contentType,
    fileSize: deliverable.fileSize,
    createdAt: iso(deliverable.createdAt),
  };
}
