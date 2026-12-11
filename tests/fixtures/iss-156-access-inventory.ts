/**
 * Reviewed access classification for every direct Drizzle query against the
 * seven ISS-156 protected tables. `tables` is a multiset: repetitions preserve
 * the number of query sites in the entry point, so adding/removing a direct
 * query requires an explicit inventory review.
 *
 * These are intended access classes, not proof that the source currently uses
 * an RLS-scoped executor. The current global-db wiring gap is tracked in the
 * implementation plan and remains a cutover blocker.
 */
export type Iss156AccessClass = "U" | "G" | "P" | "A" | "C" | "S";

export interface Iss156QueryInventoryEntry {
  file: string;
  entrypoint: string;
  access: readonly Iss156AccessClass[];
  tables: readonly string[];
}

export const iss156QueryInventory = [
  {
    file: "src/app/[locale]/account/page.tsx",
    entrypoint: "AccountPage",
    access: ["U"],
    tables: ["orders", "deliverables", "bookings"],
  },
  {
    file: "src/app/[locale]/admin/customers/[id]/page.tsx",
    entrypoint: "CustomerDetailContent",
    access: ["S"],
    tables: ["orders", "bookings", "deliverables"],
  },
  {
    file: "src/app/[locale]/admin/deliverables/page.tsx",
    entrypoint: "AdminDeliverablesPage",
    access: ["S"],
    tables: ["orders", "deliverables"],
  },
  {
    file: "src/app/[locale]/admin/orders/[orderNumber]/page.tsx",
    entrypoint: "AdminOrderDetailPage",
    access: ["S"],
    tables: ["orders", "order_items", "bookings"],
  },
  {
    file: "src/app/[locale]/admin/orders/page.tsx",
    entrypoint: "AdminOrdersPage",
    access: ["S"],
    tables: ["orders"],
  },
  {
    file: "src/app/[locale]/admin/page.tsx",
    entrypoint: "DashboardContent",
    access: ["S"],
    tables: ["orders", "bookings"],
  },
  {
    file: "src/app/[locale]/admin/page.tsx",
    entrypoint: "countTodaySessions",
    access: ["S"],
    tables: ["bookings"],
  },
  {
    file: "src/app/[locale]/admin/sessions/page.tsx",
    entrypoint: "AdminSessionsPage",
    access: ["S"],
    tables: ["bookings"],
  },
  {
    file: "src/app/[locale]/orders/[orderNumber]/page.tsx",
    entrypoint: "OrderPage",
    access: ["P"],
    tables: ["orders", "order_items", "deliverables"],
  },
  {
    file: "src/app/actions/portal.ts",
    entrypoint: "revalidateOrderSurfaces",
    access: ["S"],
    tables: ["orders"],
  },
  {
    file: "src/app/actions/portal.ts",
    entrypoint: "performUpdateBookingSessionStatusAction",
    access: ["C", "S"],
    tables: ["bookings", "bookings"],
  },
  {
    file: "src/app/actions/portal.ts",
    entrypoint: "assignBookingAction",
    access: ["S"],
    tables: ["bookings"],
  },
  {
    file: "src/app/api/v1/_lib/cart.ts",
    entrypoint: "resolveCartId",
    access: ["U", "G"],
    tables: ["carts"],
  },
  {
    file: "src/app/api/v1/account/bookings/[bookingNumber]/cancel/route.ts",
    entrypoint: "POST",
    access: ["U"],
    tables: ["bookings"],
  },
  {
    file: "src/app/api/v1/account/bookings/[bookingNumber]/reschedule/route.ts",
    entrypoint: "POST",
    access: ["U"],
    tables: ["bookings"],
  },
  {
    file: "src/app/api/v1/account/bookings/route.ts",
    entrypoint: "GET",
    access: ["U"],
    tables: ["bookings"],
  },
  {
    file: "src/modules/ai-deliverables/service.ts",
    entrypoint: "AiDeliverablesService.enqueueGenerationJob",
    access: ["S"],
    tables: ["deliverables"],
  },
  {
    file: "src/modules/ai-deliverables/service.ts",
    entrypoint: "AiDeliverablesService.processGenerationJob",
    access: ["S"],
    tables: ["deliverables"],
  },
  {
    file: "src/modules/ai-deliverables/service.ts",
    entrypoint: "AiDeliverablesService.recordSkippedBudget",
    access: ["S"],
    tables: ["deliverables"],
  },
  {
    file: "src/modules/ai-deliverables/service.ts",
    entrypoint: "AiDeliverablesService.getOrderTokensUsed",
    access: ["S"],
    tables: ["deliverables"],
  },
  {
    file: "src/modules/ai-deliverables/service.ts",
    entrypoint: "AiDeliverablesService.getDailyTokensUsed",
    access: ["S"],
    tables: ["deliverables"],
  },
  {
    file: "src/modules/ai-deliverables/service.ts",
    entrypoint: "AiDeliverablesService.countRecentGenerations",
    access: ["S"],
    tables: ["deliverables"],
  },
  {
    file: "src/modules/ai-deliverables/service.ts",
    entrypoint: "AiDeliverablesService.getLlmSpendSummary",
    access: ["S"],
    tables: ["deliverables", "deliverables", "deliverables", "deliverables"],
  },
  {
    file: "src/modules/ai-deliverables/service.ts",
    entrypoint: "AiDeliverablesService.getOrderDeliverablesWithUrls",
    access: ["S"],
    tables: ["deliverables"],
  },
  {
    file: "src/modules/api/admin-orders.ts",
    entrypoint: "listOrdersForAdmin",
    access: ["S"],
    tables: ["orders"],
  },
  {
    file: "src/modules/api/admin-sessions.ts",
    entrypoint: "listSessionsForAdmin",
    access: ["S"],
    tables: ["bookings"],
  },
  {
    file: "src/modules/api/admin-sessions.ts",
    entrypoint: "getSessionForAdmin",
    access: ["S"],
    tables: ["bookings"],
  },
  {
    file: "src/modules/api/admin-sessions.ts",
    entrypoint: "updateSessionStatus",
    access: ["S"],
    tables: ["bookings", "bookings"],
  },
  {
    file: "src/modules/api/admin-sessions.ts",
    entrypoint: "reassignSession",
    access: ["S"],
    tables: ["bookings"],
  },
  {
    file: "src/modules/auth/service.ts",
    entrypoint: "inspectSessionToken",
    access: ["A"],
    tables: ["sessions"],
  },
  {
    file: "src/modules/auth/session-security.ts",
    entrypoint: "revalidateActorInTransaction",
    access: ["A"],
    tables: ["sessions"],
  },
  {
    file: "src/modules/auth/session-security.ts",
    entrypoint: "revokeSessions",
    access: ["A", "S"],
    tables: ["sessions", "sessions"],
  },
  {
    file: "src/modules/booking/jobs.ts",
    entrypoint: "processExpiredPendingBookings",
    access: ["S"],
    tables: ["bookings", "bookings"],
  },
  {
    file: "src/modules/booking/jobs.ts",
    entrypoint: "dispatchReminders",
    access: ["S"],
    tables: ["bookings", "bookings"],
  },
  {
    file: "src/modules/booking/jobs.ts",
    entrypoint: "processUpcomingBookingReminders",
    access: ["S"],
    tables: ["bookings", "bookings"],
  },
  {
    file: "src/modules/booking/service.ts",
    entrypoint: "getAvailableSlotsForVariant",
    access: ["S"],
    tables: ["bookings"],
  },
  {
    file: "src/modules/booking/service.ts",
    entrypoint: "reserveSlotForCheckout",
    access: ["U", "G", "S"],
    tables: ["bookings"],
  },
  {
    file: "src/modules/booking/service.ts",
    entrypoint: "resolveBookingRecipient",
    access: ["S"],
    tables: ["orders"],
  },
  {
    file: "src/modules/booking/service.ts",
    entrypoint: "confirmBookingForOrder",
    access: ["S"],
    tables: ["bookings", "bookings"],
  },
  {
    file: "src/modules/booking/service.ts",
    entrypoint: "rescheduleBooking",
    access: ["U", "C", "S"],
    tables: ["bookings", "bookings"],
  },
  {
    file: "src/modules/booking/service.ts",
    entrypoint: "cancelBooking",
    access: ["U", "C", "S"],
    tables: ["bookings", "bookings"],
  },
  {
    file: "src/modules/cart/service.ts",
    entrypoint: "CartService.getOrCreateGuestCart",
    access: ["G"],
    tables: ["carts", "carts"],
  },
  {
    file: "src/modules/cart/service.ts",
    entrypoint: "CartService.getOrCreateUserCart",
    access: ["U"],
    tables: ["carts", "carts"],
  },
  {
    file: "src/modules/cart/service.ts",
    entrypoint: "CartService.getCart",
    access: ["U", "G"],
    tables: ["carts"],
  },
  {
    file: "src/modules/cart/service.ts",
    entrypoint: "CartService.addItem",
    access: ["U", "G"],
    tables: ["cart_items", "cart_items", "cart_items"],
  },
  {
    file: "src/modules/cart/service.ts",
    entrypoint: "CartService.updateItemQuantity",
    access: ["U", "G"],
    tables: ["cart_items", "cart_items", "cart_items"],
  },
  {
    file: "src/modules/cart/service.ts",
    entrypoint: "CartService.removeItem",
    access: ["U", "G"],
    tables: ["cart_items"],
  },
  {
    file: "src/modules/cart/service.ts",
    entrypoint: "CartService.clearCart",
    access: ["U", "G"],
    tables: ["cart_items"],
  },
  {
    file: "src/modules/cart/service.ts",
    entrypoint: "CartService.mergeGuestCart",
    access: ["U", "G"],
    tables: ["carts", "carts", "cart_items", "cart_items", "cart_items", "cart_items"],
  },
  {
    file: "src/modules/collaborators/service.ts",
    entrypoint: "CollaboratorService.getAssignedOrdersForCollaborator",
    access: ["C"],
    tables: ["orders", "order_items"],
  },
  {
    file: "src/modules/collaborators/service.ts",
    entrypoint: "CollaboratorService.assignOrder",
    access: ["S"],
    tables: ["orders"],
  },
  {
    file: "src/modules/collaborators/service.ts",
    entrypoint: "CollaboratorService.updateAssignedOrderStatus",
    access: ["C", "S"],
    tables: ["orders", "orders"],
  },
  {
    file: "src/modules/collaborators/service.ts",
    entrypoint: "CollaboratorService.getCollaboratorSessions",
    access: ["C"],
    tables: ["bookings"],
  },
  {
    file: "src/modules/deliverables/download.ts",
    entrypoint: "createAuthorizedDownloadUrl",
    access: ["U", "P"],
    tables: ["deliverables", "orders"],
  },
  {
    file: "src/modules/deliverables/service.ts",
    entrypoint: "DeliverableService.createDeliverable",
    access: ["S"],
    tables: ["deliverables"],
  },
  {
    file: "src/modules/deliverables/service.ts",
    entrypoint: "DeliverableService.getDeliverable",
    access: ["S"],
    tables: ["deliverables"],
  },
  {
    file: "src/modules/deliverables/service.ts",
    entrypoint: "DeliverableService.listDeliverablesByOrder",
    access: ["S"],
    tables: ["deliverables"],
  },
  {
    file: "src/modules/deliverables/service.ts",
    entrypoint: "DeliverableService.listDeliverablesByUser",
    access: ["S"],
    tables: ["deliverables"],
  },
  {
    file: "src/modules/email/service.ts",
    entrypoint: "EmailService.sendOrderConfirmation",
    access: ["S"],
    tables: ["orders", "order_items"],
  },
  {
    file: "src/modules/identity/service.ts",
    entrypoint: "authenticateUser",
    access: ["A"],
    tables: ["sessions"],
  },
  {
    file: "src/modules/identity/service.ts",
    entrypoint: "createSessionToken",
    access: ["A"],
    tables: ["sessions"],
  },
  {
    file: "src/modules/identity/service.ts",
    entrypoint: "validateSessionToken",
    access: ["A"],
    tables: ["sessions", "sessions"],
  },
  {
    file: "src/modules/identity/service.ts",
    entrypoint: "invalidateSession",
    access: ["A"],
    tables: ["sessions"],
  },
  {
    file: "src/modules/orders/hooks.ts",
    entrypoint: "onOrderPaid",
    access: ["S"],
    tables: ["orders", "order_items"],
  },
  {
    file: "src/modules/orders/service.ts",
    entrypoint: "OrderService.checkout",
    access: ["U", "G"],
    tables: ["orders", "orders", "order_items"],
  },
  {
    file: "src/modules/orders/service.ts",
    entrypoint: "OrderService.getOrderById",
    access: ["U", "G", "P", "S"],
    tables: ["orders"],
  },
  {
    file: "src/modules/orders/service.ts",
    entrypoint: "OrderService.getLatestOrderByIdempotencyPrefix",
    access: ["U", "G"],
    tables: ["orders"],
  },
  {
    file: "src/modules/orders/service.ts",
    entrypoint: "OrderService.cancelPendingOrderAndReleaseStock",
    access: ["S"],
    tables: ["orders", "order_items"],
  },
  {
    file: "src/modules/orders/service.ts",
    entrypoint: "OrderService.getOrderByNumber",
    access: ["P", "S"],
    tables: ["orders"],
  },
  {
    file: "src/modules/orders/service.ts",
    entrypoint: "OrderService.listUserOrders",
    access: ["U"],
    tables: ["orders"],
  },
  {
    file: "src/modules/orders/service.ts",
    entrypoint: "OrderService.updateOrderStatus",
    access: ["S"],
    tables: ["orders"],
  },
  {
    file: "src/modules/payments/service.ts",
    entrypoint: "PaymentService.processWebhook",
    access: ["S"],
    tables: ["order_items", "orders", "orders"],
  },
  {
    file: "src/modules/privacy/deletion.ts",
    entrypoint: "requestAccountDeletion",
    access: ["U", "S"],
    tables: ["orders", "bookings"],
  },
  {
    file: "src/modules/privacy/deletion.ts",
    entrypoint: "prepared",
    access: ["S"],
    tables: ["orders", "bookings", "deliverables"],
  },
  {
    file: "src/modules/privacy/deletion.ts",
    entrypoint: "executeAccountDeletion",
    access: ["S"],
    tables: [
      "orders",
      "orders",
      "bookings",
      "bookings",
      "deliverables",
      "deliverables",
      "sessions",
    ],
  },
  {
    file: "src/modules/privacy/email-verification.ts",
    entrypoint: "confirmEmailVerification",
    access: ["A"],
    tables: ["sessions"],
  },
  {
    file: "src/modules/privacy/export.ts",
    entrypoint: "buildAccountExport",
    access: ["U", "S"],
    tables: ["orders", "order_items", "bookings", "deliverables"],
  },
  {
    file: "src/modules/privacy/rectification.ts",
    entrypoint: "applyContactRectification",
    access: ["S"],
    tables: ["orders", "orders", "bookings", "bookings"],
  },
  {
    file: "src/modules/privacy/retention.ts",
    entrypoint: "runRetention",
    access: ["S"],
    tables: [
      "sessions",
      "sessions",
      "orders",
      "orders",
      "bookings",
      "bookings",
      "deliverables",
      "deliverables",
    ],
  },
] as const satisfies readonly Iss156QueryInventoryEntry[];
