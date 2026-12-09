import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { eq, inArray } from "drizzle-orm";
import { db } from "@/infrastructure/db/client";
import {
  bookingConfigs,
  collaboratorAvailability,
  collaboratorProfiles,
  orders,
  users,
} from "@/infrastructure/db/schema";
import { registerCustomerAccount } from "@/modules/identity/auth-session";
import { registerUser } from "@/modules/identity/service";
import { catalogService } from "@/modules/catalog/service";
import { POST as loginPOST } from "@/app/api/v1/auth/login/route";
import { GET as cartGET, POST as cartPOST } from "@/app/api/v1/cart/route";
import { GET as productsGET } from "@/app/api/v1/catalog/products/route";
import { GET as productDetailGET } from "@/app/api/v1/catalog/products/[slug]/route";
import { GET as slotsGET } from "@/app/api/v1/booking/slots/route";
import { POST as reservePOST } from "@/app/api/v1/booking/reserve/route";
import { POST as checkoutPOST } from "@/app/api/v1/checkout/route";
import { POST as reassignPOST } from "@/app/api/v1/admin/sessions/[bookingNumber]/reassign/route";
import { PATCH as sessionPATCH } from "@/app/api/v1/admin/sessions/[bookingNumber]/route";
import { seedLegalDefaults } from "@/modules/compliance/seed";
import { ApiCheckoutSchema } from "@/modules/checkout/service";
import { POST as newsletterPOST } from "@/app/api/v1/newsletter/route";
import { GET as accountOrdersGET } from "@/app/api/v1/account/orders/route";
import { GET as accountOrderGET } from "@/app/api/v1/account/orders/[orderNumber]/route";
import { GET as accountBookingsGET } from "@/app/api/v1/account/bookings/route";
import { GET as adminOrdersGET } from "@/app/api/v1/admin/orders/route";
import { GET as adminOrderGET } from "@/app/api/v1/admin/orders/[orderNumber]/route";
import { GET as adminProductsGET } from "@/app/api/v1/admin/products/route";
import { POST as adminPromptsPOST } from "@/app/api/v1/admin/products/[id]/prompts/route";
import { GET as specGET } from "@/app/spec/route";
import { GET as agentSpecGET } from "@/app/spec/agent/route";

const BASE = "http://localhost:3000";
const PASSWORD = "HeadlessApiPassword123!";
const emptyContext = { params: Promise.resolve({}) };

interface Envelope<T> {
  data: T;
  meta?: Record<string, unknown>;
}

interface LoginData {
  token: string;
  expiresAt: string;
  user: { id: string; email: string; role: string };
}

interface CartData {
  cartId: string;
  itemCount: number;
  subtotalInCents: number;
  items: Array<{ id: string; productTitle: string; selectedOptions: unknown[] }>;
}

interface CheckoutData {
  orderNumber: string;
  redirectUrl: string | null;
  paymentStatus: string;
  provider: string;
  order: {
    totalInCents: number;
    subtotalInCents?: number;
    taxInCents?: number;
    shippingInCents?: number;
  } | null;
}

interface OrderDetailData {
  orderNumber: string;
  status: string;
  totalInCents: number;
  items: Array<{ productTitle: string; optionsSnapshot: unknown[] }>;
}

interface Slot {
  start: string;
  end: string;
  availableCollaboratorIds: string[];
}

interface AdminOrderData {
  orderNumber: string;
  status: string;
  totalInCents?: number;
  items?: Array<{ unitPriceInCents?: number }>;
}

const MONEY_KEYS = new Set([
  "subtotalInCents",
  "taxInCents",
  "shippingInCents",
  "totalInCents",
  "unitPriceInCents",
  "totalPriceInCents",
  "amountInCents",
  "revenue",
]);

function collectMoneyKeys(value: unknown, found: string[] = []): string[] {
  if (Array.isArray(value)) {
    for (const item of value) collectMoneyKeys(item, found);
    return found;
  }
  if (value && typeof value === "object") {
    for (const [key, nested] of Object.entries(value as Record<string, unknown>)) {
      if (MONEY_KEYS.has(key)) found.push(key);
      collectMoneyKeys(nested, found);
    }
  }
  return found;
}

function request(
  pathname: string,
  options: { method?: string; body?: unknown; token?: string; cartId?: string } = {},
): NextRequest {
  const headers: Record<string, string> = {};
  if (options.body !== undefined) headers["content-type"] = "application/json";
  if (options.token) headers.authorization = `Bearer ${options.token}`;
  if (options.cartId) headers["x-cart-id"] = options.cartId;

  return new NextRequest(`${BASE}${pathname}`, {
    method: options.method ?? "GET",
    headers,
    ...(options.body === undefined ? {} : { body: JSON.stringify(options.body) }),
  });
}

async function login(email: string, password: string): Promise<string> {
  const response = await loginPOST(
    request("/api/v1/auth/login", { method: "POST", body: { email, password } }),
    emptyContext,
  );
  const text = await response.clone().text();
  expect(response.status, text).toBe(200);
  const body = (await response.json()) as Envelope<LoginData>;
  expect(body.data.token).toBeTruthy();
  return body.data.token;
}

describe("Integration: Headless API journey (zero-cookie client)", () => {
  const unique = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const customerEmail = `api-customer-${unique}@example.com`;
  const collaboratorEmail = `api-collaborator-${unique}@example.com`;
  const adminEmail = `api-admin-${unique}@example.com`;

  let customerToken: string;
  let collaboratorToken: string;
  let adminToken: string;
  let collaboratorUserId: string;
  let customerUserId: string;
  let variantId: string;
  let bookingVariantId: string;
  let productTitle: string;
  let productSlug: string;
  let productId: string;
  let cartId: string;
  let orderNumber: string;
  let sessionBookingNumber: string;

  beforeAll(async () => {
    await seedLegalDefaults(db);
    // Deterministic provider flow: no outbound payment call, no fake keys.
    vi.stubEnv("STRIPE_SECRET_KEY", "");
    vi.stubEnv("CONEKTA_PRIVATE_KEY", "");
    vi.stubEnv("NEXT_PUBLIC_APP_URL", BASE);

    const customer = await registerCustomerAccount(customerEmail, PASSWORD);
    customerUserId = customer.id;

    const collaborator = await registerUser({
      email: collaboratorEmail,
      password: PASSWORD,
    });
    collaboratorUserId = collaborator.id;
    await db.update(users).set({ role: "collaborator" }).where(eq(users.id, collaborator.id));

    await registerUser({ email: adminEmail, password: PASSWORD, role: "admin" });

    await db.insert(collaboratorProfiles).values({
      userId: collaboratorUserId,
      displayName: "API Specialist",
      isAcceptingBookings: true,
    });
    for (let day = 0; day <= 6; day++) {
      await db.insert(collaboratorAvailability).values({
        collaboratorId: collaboratorUserId,
        dayOfWeek: day,
        startMinutes: 540,
        endMinutes: 1020,
      });
    }

    productTitle = `Headless API Product ${unique}`;
    productSlug = `headless-api-${unique}`;
    const product = await catalogService.createProduct({
      title: productTitle,
      slug: productSlug,
      productType: "physical",
      attributes: { color: "black", material: "cotton" },
      variants: [
        {
          name: "Standard",
          sku: `SKU-API-${unique}`,
          priceInCents: 2500,
          currency: "USD",
          initialStock: 20,
          compareAtPriceInCents: 3000,
        },
      ],
    });
    const fullProduct = await catalogService.getProductById(product.id);
    variantId = fullProduct!.variants[0]!.id;
    productId = product.id;

    const bookingProduct = await catalogService.createProduct({
      title: `API Booking Session ${unique}`,
      slug: `api-booking-${unique}`,
      productType: "booking",
      variants: [
        {
          name: "Session",
          sku: `SKU-BOOK-${unique}`,
          priceInCents: 5000,
          currency: "USD",
          initialStock: 10,
        },
      ],
    });
    const fullBooking = await catalogService.getProductById(bookingProduct.id);
    bookingVariantId = fullBooking!.variants[0]!.id;
    await db.insert(bookingConfigs).values({
      variantId: bookingVariantId,
      durationMinutes: 30,
      bufferMinutes: 0,
      assigneeMode: "any",
    });
  });

  afterAll(() => {
    vi.unstubAllEnvs();
  });

  it("registers/logs in and browses the catalog with no cookie", async () => {
    customerToken = await login(customerEmail, PASSWORD);

    const response = await specGET(request("/spec"));
    expect(response.status).toBe(200);
    const spec = (await response.json()) as {
      openapi: string;
      paths: Record<string, unknown>;
      servers: Array<{ url: string }>;
    };
    expect(spec.openapi).toBe("3.1.0");
    expect(spec.paths["/api/v1/cart"]).toBeDefined();
    expect(spec.servers[0]?.url).toBe(BASE);

    const agentResponse = await agentSpecGET(request("/spec/agent"));
    expect(agentResponse.status).toBe(200);
    expect(agentResponse.headers.get("content-type")).toContain("text/markdown");
    expect(await agentResponse.text()).toContain("Option 1 — Public storefront only");

    const listResponse = await productsGET(
      request(
        `/api/v1/catalog/products?q=headless&attributes=${encodeURIComponent(
          JSON.stringify({ color: "black" })
        )}`
      ),
      emptyContext
    );
    expect(listResponse.status, await listResponse.clone().text()).toBe(200);
    const listed = (await listResponse.json()) as Envelope<
      Array<{ slug: string; variants: Array<{ compareAtPriceInCents: number | null }> }>
    >;
    expect(listed.data.some((entry) => entry.slug === productSlug)).toBe(true);
    expect(listed.data[0]?.variants[0]?.compareAtPriceInCents).toBe(3000);

    const detailResponse = await productDetailGET(
      request(`/api/v1/catalog/products/${productSlug}`),
      { params: Promise.resolve({ slug: productSlug }) }
    );
    expect(detailResponse.status, await detailResponse.clone().text()).toBe(200);
    const detail = (await detailResponse.json()) as Envelope<{
      slug: string;
      attributes: Record<string, string>;
      variants: Array<{ compareAtPriceInCents: number | null; availableStock: number }>;
    }>;
    expect(detail.data.slug).toBe(productSlug);
    expect(detail.data.attributes.color).toBe("black");
    expect(detail.data.variants[0]?.availableStock).toBe(20);
  });

  it("completes browse → cart → reserve slot → checkout → order with Bearer + X-Cart-Id only", async () => {
    const me = await login(customerEmail, PASSWORD);
    customerToken = me;

    const cartResponse = await cartPOST(
      request("/api/v1/cart", {
        method: "POST",
        token: customerToken,
        body: { variantId, quantity: 2 },
      }),
      emptyContext,
    );
    expect(cartResponse.status, await cartResponse.clone().text()).toBe(200);
    const cart = (await cartResponse.json()) as Envelope<CartData>;
    cartId = cart.data.cartId;
    expect(cartId).toBeTruthy();
    expect(cart.data.itemCount).toBe(2);
    expect(Array.isArray(cart.data.items[0]?.selectedOptions)).toBe(true);
    expect(cartResponse.headers.get("x-cart-id")).toBe(cartId);

    const readCart = await cartGET(
      request("/api/v1/cart", { token: customerToken, cartId }),
      emptyContext,
    );
    expect(readCart.status).toBe(200);
    const readBody = (await readCart.json()) as Envelope<CartData>;
    expect(readBody.data.cartId).toBe(cartId);
    expect(readBody.data.items[0]?.productTitle).toBe(productTitle);

    // A user-owned cart is not accessible by possession alone.
    const anonymousCart = await cartGET(
      request("/api/v1/cart", { cartId }),
      emptyContext
    );
    expect(anonymousCart.status).toBe(404);

    const rangeStart = new Date();
    rangeStart.setUTCDate(rangeStart.getUTCDate() + 1);
    rangeStart.setUTCHours(0, 0, 0, 0);
    const rangeEnd = new Date(rangeStart);
    rangeEnd.setUTCDate(rangeEnd.getUTCDate() + 2);

    const slotsResponse = await slotsGET(
      request(
        `/api/v1/booking/slots?variantId=${bookingVariantId}&start=${encodeURIComponent(
          rangeStart.toISOString(),
        )}&end=${encodeURIComponent(rangeEnd.toISOString())}`,
      ),
      emptyContext,
    );
    expect(slotsResponse.status, await slotsResponse.clone().text()).toBe(200);
    const slots = (await slotsResponse.json()) as Envelope<Slot[]>;
    expect(slots.data.length, "expected at least one available slot").toBeGreaterThan(0);
    const slot = slots.data[0]!;

    const reserveResponse = await reservePOST(
      request("/api/v1/booking/reserve", {
        method: "POST",
        token: customerToken,
        body: {
          variantId: bookingVariantId,
          scheduledStartAt: slot.start,
          scheduledEndAt: slot.end,
        },
      }),
      emptyContext,
    );
    expect(reserveResponse.status, await reserveResponse.clone().text()).toBe(201);
    const booking = (await reserveResponse.json()) as Envelope<{
      bookingNumber: string;
      status: string;
    }>;
    expect(booking.data.bookingNumber).toBeTruthy();
    expect(booking.data.status).toBe("pending");
    sessionBookingNumber = booking.data.bookingNumber;

    const bookingsResponse = await accountBookingsGET(
      request("/api/v1/account/bookings", { token: customerToken }),
      emptyContext,
    );
    expect(bookingsResponse.status).toBe(200);
    const bookings = (await bookingsResponse.json()) as Envelope<Array<{ bookingNumber: string }>>;
    expect(bookings.data.some((entry) => entry.bookingNumber === booking.data.bookingNumber)).toBe(
      true,
    );

    const checkoutResponse = await checkoutPOST(
      request("/api/v1/checkout", {
        method: "POST",
        token: customerToken,
        cartId,
        body: {
          acceptTerms: true,
          acceptPrivacy: true,
          shippingAddress: {
            fullName: "API Buyer",
            line1: "1 Test Way",
            city: "Austin",
            state: "TX",
            postalCode: "78701",
            country: "US",
          },
          paymentProvider: "stripe",
          // F1 pin: hostile client-supplied pricing fields must be ignored —
          // the schema does not accept them and server policy applies instead.
          shippingInCents: 0,
          taxRateBps: 0,
        },
      }),
      emptyContext,
    );
    expect(checkoutResponse.status, await checkoutResponse.clone().text()).toBe(200);
    const checkout = (await checkoutResponse.json()) as Envelope<CheckoutData>;
    orderNumber = checkout.data.orderNumber;
    expect(orderNumber).toMatch(/^ORD-/);
    expect(checkout.data.paymentStatus).toBe("not_configured");
    expect(checkout.data.redirectUrl).toBeNull();
    expect(checkout.data.order?.totalInCents).toBeGreaterThan(0);
    // Server-side policy: 2 × 2500 subtotal + 500 flat shipping + 16% tax.
    // A client sending shippingInCents: 0 / taxRateBps: 0 must NOT get those.
    expect(checkout.data.order?.subtotalInCents).toBe(5000);
    expect(checkout.data.order?.shippingInCents).toBe(500);
    expect(checkout.data.order?.taxInCents).toBe(800);
    expect(checkout.data.order?.totalInCents).toBe(6300);

    const clearedCart = await cartGET(
      request("/api/v1/cart", { token: customerToken, cartId }),
      emptyContext,
    );
    const cleared = (await clearedCart.json()) as Envelope<CartData>;
    expect(cleared.data.itemCount).toBe(0);

    const orderResponse = await accountOrderGET(
      request(`/api/v1/account/orders/${orderNumber}`, { token: customerToken }),
      { params: Promise.resolve({ orderNumber }) },
    );
    expect(orderResponse.status, await orderResponse.clone().text()).toBe(200);
    const order = (await orderResponse.json()) as Envelope<OrderDetailData>;
    expect(order.data.status).toBe("pending_payment");
    expect(order.data.totalInCents).toBeGreaterThan(0);
    expect(order.data.items[0]?.productTitle).toBe(productTitle);
    expect(Array.isArray(order.data.items[0]?.optionsSnapshot)).toBe(true);

    const ordersResponse = await accountOrdersGET(
      request("/api/v1/account/orders", { token: customerToken }),
      emptyContext,
    );
    expect(ordersResponse.status).toBe(200);
    const ordersBody = (await ordersResponse.json()) as Envelope<Array<{ orderNumber: string }>>;
    expect(ordersBody.data.some((entry) => entry.orderNumber === orderNumber)).toBe(true);
  });

  it("validates the checkout locale against the routing config (F3)", () => {
    const address = {
      fullName: "API Buyer",
      line1: "1 Test Way",
      city: "Austin",
      state: "TX",
      postalCode: "78701",
      country: "US",
    };
    const bad = ApiCheckoutSchema.safeParse({ acceptTerms: true, acceptPrivacy: true, shippingAddress: address, locale: "xx" });
    expect(bad.success).toBe(false);

    const ok = ApiCheckoutSchema.safeParse({ acceptTerms: true, acceptPrivacy: true, shippingAddress: address });
    expect(ok.success).toBe(true);
    if (ok.success) expect(ok.data.locale).toBe("en");

    const esmx = ApiCheckoutSchema.safeParse({ acceptTerms: true, acceptPrivacy: true, shippingAddress: address, locale: "es-MX" });
    expect(esmx.success).toBe(true);
  });

  it("reassign validates assignee eligibility: active collaborator only (F2)", async () => {
    const adminTokenLocal = await login(adminEmail, PASSWORD);
    const reassignTo = (targetUserId: string) =>
      reassignPOST(
        request(`/api/v1/admin/sessions/${sessionBookingNumber}/reassign`, {
          method: "POST",
          token: adminTokenLocal,
          body: { collaboratorId: targetUserId },
        }),
        { params: Promise.resolve({ bookingNumber: sessionBookingNumber }) },
      );

    // 1. Deactivated user holding a collaborator profile → 422.
    const deactivated = await registerUser({
      email: `api-inactive-${unique}@example.com`,
      password: PASSWORD,
    });
    await db.update(users).set({ role: "collaborator", isActive: false }).where(eq(users.id, deactivated.id));
    await db.insert(collaboratorProfiles).values({
      userId: deactivated.id,
      displayName: "Inactive Specialist",
    });
    const deniedResponse = await reassignTo(deactivated.id);
    expect(deniedResponse.status, await deniedResponse.clone().text()).toBe(422);
    const deniedBody = (await deniedResponse.json()) as { error: { code: string } };
    expect(deniedBody.error.code).toBe("invalid_collaborator");

    // 2. User without a collaborator profile → 404.
    const plainUser = await registerUser({
      email: `api-plain-${unique}@example.com`,
      password: PASSWORD,
    });
    expect((await reassignTo(plainUser.id)).status).toBe(404);

    // 3. Active collaborator → 200 and the booking moves to them.
    const active = await registerUser({
      email: `api-active-${unique}@example.com`,
      password: PASSWORD,
    });
    await db.update(users).set({ role: "collaborator" }).where(eq(users.id, active.id));
    await db.insert(collaboratorProfiles).values({
      userId: active.id,
      displayName: "Active Specialist",
    });
    const okResponse = await reassignTo(active.id);
    expect(okResponse.status, await okResponse.clone().text()).toBe(200);
    const okBody = (await okResponse.json()) as Envelope<{ collaboratorId: string }>;
    expect(okBody.data.collaboratorId).toBe(active.id);

    // Restore the booking to the fixture collaborator, then clean up the
    // inserted users (profiles cascade; the bookings FK requires the restore).
    const restore = await reassignTo(collaboratorUserId);
    expect(restore.status).toBe(200);
    await db.delete(users).where(inArray(users.id, [deactivated.id, plainUser.id, active.id]));
  });

  it("enforces the booking state machine on session status PATCHes (F7)", async () => {
    const collabTok = await login(collaboratorEmail, PASSWORD);
    const adminTok = await login(adminEmail, PASSWORD);
    const patch = (token: string, body: unknown) =>
      sessionPATCH(
        request(`/api/v1/admin/sessions/${sessionBookingNumber}`, {
          method: "PATCH",
          token,
          body,
        }),
        { params: Promise.resolve({ bookingNumber: sessionBookingNumber }) },
      );

    // The journey booking is pending and assigned to the fixture collaborator.
    // A collaborator may not touch a pending booking at all.
    const collabDenied = await patch(collabTok, { status: "completed" });
    expect(collabDenied.status, await collabDenied.clone().text()).toBe(422);
    const collabBody = (await collabDenied.json()) as {
      error: { code: string; message: string };
    };
    expect(collabBody.error.code).toBe("transition_denied");
    expect(collabBody.error.message).toMatch(/only update confirmed bookings/i);

    // Admin confirms, then the collaborator may complete it (confirmed → completed).
    expect((await patch(adminTok, { status: "confirmed" })).status).toBe(200);
    expect((await patch(collabTok, { status: "completed" })).status).toBe(200);

    // Admin remains unrestricted for cleanup.
    expect((await patch(adminTok, { status: "cancelled" })).status).toBe(200);
  });

  it("enforces collaborator revenue opacity and capability denial", async () => {
    collaboratorToken = await login(collaboratorEmail, PASSWORD);

    await db
      .update(orders)
      .set({ assignedToUserId: collaboratorUserId })
      .where(eq(orders.orderNumber, orderNumber));

    const listResponse = await adminOrdersGET(
      request("/api/v1/admin/orders", { token: collaboratorToken }),
      emptyContext,
    );
    expect(listResponse.status, await listResponse.clone().text()).toBe(200);
    const listBody = (await listResponse.json()) as Envelope<AdminOrderData[]> & {
      meta: { revenueVisible: boolean };
    };
    expect(listBody.meta.revenueVisible).toBe(false);
    expect(listBody.data.some((entry) => entry.orderNumber === orderNumber)).toBe(true);
    expect(collectMoneyKeys(listBody)).toEqual([]);

    const detailResponse = await adminOrderGET(
      request(`/api/v1/admin/orders/${orderNumber}`, { token: collaboratorToken }),
      { params: Promise.resolve({ orderNumber }) },
    );
    expect(detailResponse.status, await detailResponse.clone().text()).toBe(200);
    const detailBody = (await detailResponse.json()) as Envelope<Record<string, unknown>>;
    expect(collectMoneyKeys(detailBody)).toEqual([]);

    const productsResponse = await adminProductsGET(
      request("/api/v1/admin/products", { token: collaboratorToken }),
      emptyContext,
    );
    expect(productsResponse.status).toBe(403);
  });

  it("shows full monetary fields to an admin token", async () => {
    adminToken = await login(adminEmail, PASSWORD);

    const listResponse = await adminOrdersGET(
      request("/api/v1/admin/orders", { token: adminToken }),
      emptyContext,
    );
    expect(listResponse.status, await listResponse.clone().text()).toBe(200);
    const listBody = (await listResponse.json()) as Envelope<AdminOrderData[]> & {
      meta: { revenueVisible: boolean };
    };
    expect(listBody.meta.revenueVisible).toBe(true);
    const matching = listBody.data.find((entry) => entry.orderNumber === orderNumber);
    expect(matching?.totalInCents).toBeGreaterThan(0);
  });

  it("generates admin prompt drafts and enforces catalog:manage", async () => {
    const admin = await login(adminEmail, PASSWORD);
    const context = { params: Promise.resolve({ id: productId }) };

    const english = await adminPromptsPOST(
      request(`/api/v1/admin/products/${productId}/prompts?locale=en`, {
        method: "POST",
        token: admin,
      }),
      context,
    );
    expect(english.status, await english.clone().text()).toBe(200);
    const englishBody = (await english.json()) as Envelope<{
      productId: string;
      locale: string;
      drafts: Array<{ id: string; prompt: string }>;
    }>;
    expect(englishBody.data.productId).toBe(productId);
    expect(englishBody.data.drafts).toHaveLength(5);
    expect(englishBody.data.drafts.map((draft) => draft.id)).toContain(
      "seo-meta-description",
    );
    expect(englishBody.data.drafts.every((draft) => draft.prompt.includes(productTitle))).toBe(
      true,
    );

    const spanish = await adminPromptsPOST(
      request(`/api/v1/admin/products/${productId}/prompts?locale=es-MX`, {
        method: "POST",
        token: admin,
      }),
      context,
    );
    expect(spanish.status, await spanish.clone().text()).toBe(200);
    const spanishBody = (await spanish.json()) as Envelope<{ locale: string }>;
    expect(spanishBody.data.locale).toBe("es-MX");

    const collaborator = await login(collaboratorEmail, PASSWORD);
    const denied = await adminPromptsPOST(
      request(`/api/v1/admin/products/${productId}/prompts`, {
        method: "POST",
        token: collaborator,
      }),
      context,
    );
    expect(denied.status).toBe(403);
  });

  it("rejects unauthenticated account access", async () => {
    const response = await accountOrdersGET(request("/api/v1/account/orders"), emptyContext);
    expect(response.status).toBe(401);
  });

  it("subscribes to the newsletter with consent and case-insensitive dedupe", async () => {
    const email = `api-newsletter-${unique}@example.com`;
    // ISS-127 AC-05: a headless client must send explicit consent; without it
    // the signup is refused server-side whatever the browser would have done.
    const noConsent = await newsletterPOST(
      request("/api/v1/newsletter", {
        method: "POST",
        body: { email, source: "api-test" },
      }),
      emptyContext
    );
    expect(noConsent.status).toBe(422);
    const noConsentBody = (await noConsent.json()) as { error?: { code?: string } };
    expect(noConsentBody.error?.code).toBe("consent_required");

    const first = await newsletterPOST(
      request("/api/v1/newsletter", {
        method: "POST",
        body: { email, source: "api-test", consent: true, locale: "en" },
      }),
      emptyContext
    );
    expect(first.status, await first.clone().text()).toBe(201);
    const firstBody = (await first.json()) as Envelope<{ status: string }>;
    expect(firstBody.data.status).toBe("subscribed");

    const duplicate = await newsletterPOST(
      request("/api/v1/newsletter", {
        method: "POST",
        body: { email: email.toUpperCase(), consent: true },
      }),
      emptyContext
    );
    expect(duplicate.status).toBe(200);
    const duplicateBody = (await duplicate.json()) as Envelope<{ status: string }>;
    expect(duplicateBody.data.status).toBe("duplicate");

    const invalid = await newsletterPOST(
      request("/api/v1/newsletter", {
        method: "POST",
        body: { email: "not-an-email", consent: true },
      }),
      emptyContext
    );
    expect(invalid.status).toBe(400);

    const honeypot = await newsletterPOST(
      request("/api/v1/newsletter", {
        method: "POST",
        body: {
          email: `api-honeypot-${unique}@example.com`,
          website: "https://bot.example",
          consent: true,
        },
      }),
      emptyContext
    );
    expect(honeypot.status).toBe(202);
  });

  it("never mutates on GET of an unsubscribe link, and unsubscribes idempotently on POST", async () => {
    // ISS-127 AC-06 at the transport layer: a mail scanner following the link
    // must not opt anyone out.
    const { issueUnsubscribeToken } = await import("@/modules/marketing/unsubscribe-token");
    const unsubscribe = await import("@/app/api/v1/newsletter/unsubscribe/route");
    const unsubscribeGET = unsubscribe.GET;
    const unsubscribePOST = unsubscribe.POST;
    const email = `api-unsub-${unique}@example.com`;

    await newsletterPOST(
      request("/api/v1/newsletter", { method: "POST", body: { email, consent: true } }),
      emptyContext,
    );

    const token = issueUnsubscribeToken({
      email,
      consentVersion: "api-test",
      issuedAt: Math.floor(Date.now() / 1000),
    });
    expect(token).toBeTruthy();

    const prefetch = await unsubscribeGET(
      request(`/api/v1/newsletter/unsubscribe?token=${encodeURIComponent(token!)}`),
      emptyContext,
    );
    expect(prefetch.status, await prefetch.clone().text()).toBe(200);
    const prefetchBody = (await prefetch.json()) as Envelope<{ valid: boolean; email: string }>;
    expect(prefetchBody.data.valid).toBe(true);
    // Only the masked address is echoed back.
    expect(prefetchBody.data.email).not.toBe(email);

    const first = await unsubscribePOST(
      request(`/api/v1/newsletter/unsubscribe?token=${encodeURIComponent(token!)}`, {
        method: "POST",
      }),
      emptyContext,
    );
    expect(first.status, await first.clone().text()).toBe(200);

    const second = await unsubscribePOST(
      request(`/api/v1/newsletter/unsubscribe?token=${encodeURIComponent(token!)}`, {
        method: "POST",
      }),
      emptyContext,
    );
    expect(second.status).toBe(200);
    const secondBody = (await second.json()) as Envelope<{ status: string }>;
    expect(secondBody.data.status).toBe("already_unsubscribed");

    const tampered = await unsubscribePOST(
      request("/api/v1/newsletter/unsubscribe?token=not-a-token", { method: "POST" }),
      emptyContext,
    );
    expect(tampered.status).toBe(400);
  });

  it("keeps the customer's order scoped to their own account", async () => {
    const other = await registerCustomerAccount(`api-other-${unique}@example.com`, PASSWORD);
    const otherToken = await login(other.email, PASSWORD);
    void customerUserId;

    const response = await accountOrderGET(
      request(`/api/v1/account/orders/${orderNumber}`, { token: otherToken }),
      { params: Promise.resolve({ orderNumber }) },
    );
    expect(response.status).toBe(404);
  });
});
