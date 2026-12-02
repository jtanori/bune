import { describe, it, expect, beforeAll } from "vitest";
import { catalogService } from "../../src/modules/catalog/service";
import { cartService } from "../../src/modules/cart/service";
import { orderService } from "../../src/modules/orders/service";
import { deliverableService } from "../../src/modules/deliverables/service";

describe("Integration: Digital Deliverables Full Workflow", () => {
  let testOrderId: string;

  beforeAll(async () => {
    // Setup order fixture
    const prod = await catalogService.createProduct({
      title: `Digital Guide ${Date.now()}`,
      slug: `digital-guide-${Date.now()}`,
      variants: [
        {
          name: "PDF Edition",
          sku: `SKU-DIG-${Date.now()}`,
          priceInCents: 2900,
          currency: "USD",
          initialStock: 100,
        },
      ],
    });
    const full = await catalogService.getProductById(prod.id);
    const variant = full?.variants[0];
    if (!variant) {
      throw new Error("Variant fixture could not be resolved");
    }
    const variantId = variant.id;

    const guestSessionId = `dig_guest_${Date.now()}`;
    const cartId = await cartService.getOrCreateGuestCart(guestSessionId);
    await cartService.addItem(cartId, { variantId, quantity: 1 });

    const order = await orderService.checkout({
      cartId,
      guestEmail: "digital_customer@commerce.local",
      idempotencyKey: `idem_dig_${Date.now()}`,
      shippingAddress: {
        fullName: "Digital Buyer",
        line1: "100 Cloud Way",
        city: "Seattle",
        state: "WA",
        postalCode: "98101",
        country: "US",
      },
      billingAddress: {
        fullName: "Digital Buyer",
        line1: "100 Cloud Way",
        city: "Seattle",
        state: "WA",
        postalCode: "98101",
        country: "US",
      },
    });

    testOrderId = order.id;
  });

  it("attaches generated PDF deliverable to order, uploads to MinIO, and provides presigned URL", async () => {
    const dummyPdfContent = "%PDF-1.4 ... simulated binary PDF payload ...";
    const pdfBuffer = Buffer.from(dummyPdfContent, "utf-8");

    const deliverable = await deliverableService.createDeliverable(
      {
        orderId: testOrderId,
        title: "Exclusive Starter Guide 2025",
        contentType: "application/pdf",
        metadata: { version: "1.0.0" },
      },
      pdfBuffer
    );

    expect(deliverable.id).toBeDefined();
    expect(deliverable.orderId).toBe(testOrderId);
    expect(deliverable.fileSize).toBe(pdfBuffer.length);
    expect(deliverable.storagePath).toContain(testOrderId);

    // List deliverables by order
    const list = await deliverableService.listDeliverablesByOrder(testOrderId);
    expect(list.length).toBeGreaterThanOrEqual(1);

    // Retrieve presigned download URL and verify download
    const downloadUrl = await deliverableService.getDownloadUrl(deliverable.id);
    expect(downloadUrl).toContain("http");

    const fetched = await fetch(downloadUrl);
    expect(fetched.ok).toBe(true);
    const body = await fetched.text();
    expect(body).toBe(dummyPdfContent);
  });
});
