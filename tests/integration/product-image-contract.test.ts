import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/infrastructure/db/client";
import { productImages, products, users } from "@/infrastructure/db/schema";
import { createSessionToken } from "@/modules/identity/service";
import { storageService } from "@/modules/storage/service";
import { POST as uploadPOST } from "@/app/api/v1/admin/products/[id]/images/route";
import { DELETE as detachDELETE } from "@/app/api/v1/admin/products/[id]/images/[imageId]/route";
import { GET as publicImageGET } from "@/app/api/v1/products/[id]/images/[imageId]/route";

const BASE = "http://localhost:3000";
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]);
const suffix = randomUUID().replaceAll("-", "");
let adminId: string;
let adminToken: string;
let productId: string;
let otherProductId: string;

const uploadSpy = vi.spyOn(storageService, "uploadFile");
const deleteSpy = vi.spyOn(storageService, "deleteFile");
const downloadSpy = vi.spyOn(storageService, "downloadFile");

function request(path: string, init: { method: string; body?: BodyInit; token?: string }): NextRequest {
  return new NextRequest(`${BASE}${path}`, {
    method: init.method,
    headers: {
      ...(init.token ? { authorization: `Bearer ${init.token}` } : {}),
      ...(init.body ? { "content-type": "image/png" } : {}),
    },
    ...(init.body ? { body: init.body } : {}),
  });
}

function params(id: string): { params: Promise<{ id: string }> } {
  return { params: Promise.resolve({ id }) };
}

beforeAll(async () => {
  const [admin] = await db
    .insert(users)
    .values({ email: `image-contract-${suffix}@example.test`, role: "admin" })
    .returning({ id: users.id });
  adminId = admin!.id;
  adminToken = await createSessionToken(adminId);

  const [product, other] = await db
    .insert(products)
    .values([
      { title: "Image contract", slug: `image-contract-${suffix}`, productType: "physical" },
      { title: "Image detach", slug: `image-detach-${suffix}`, productType: "physical" },
    ])
    .returning({ id: products.id });
  productId = product!.id;
  otherProductId = other!.id;

  await db.insert(productImages).values(
    Array.from({ length: 9 }, (_, index) => ({
      productId,
      url: `products/${productId}/${index}.png`,
      altText: null,
      sortOrder: index,
    })),
  );
});

afterAll(async () => {
  uploadSpy.mockRestore();
  deleteSpy.mockRestore();
  downloadSpy.mockRestore();
  await db.delete(products).where(eq(products.id, productId));
  await db.delete(products).where(eq(products.id, otherProductId));
  await db.delete(users).where(eq(users.id, adminId));
});

describe("ISS-218 product image contract", () => {
  it("serializes two uploads at the cap so exactly ten rows and unique sort orders remain", async () => {
    uploadSpy.mockResolvedValue({ key: "mock", bucket: "mock" });

    const responses = await Promise.all([
      uploadPOST(request(`/api/v1/admin/products/${productId}/images`, {
        method: "POST",
        token: adminToken,
        body: PNG.buffer.slice(0) as ArrayBuffer,
      }), params(productId)),
      uploadPOST(request(`/api/v1/admin/products/${productId}/images`, {
        method: "POST",
        token: adminToken,
        body: PNG.buffer.slice(0) as ArrayBuffer,
      }), params(productId)),
    ]);

    expect(responses.map((response) => response.status).sort()).toEqual([201, 422]);
    const rows = await db
      .select({ sortOrder: productImages.sortOrder })
      .from(productImages)
      .where(eq(productImages.productId, productId));
    expect(rows).toHaveLength(10);
    expect(new Set(rows.map((row) => row.sortOrder)).size).toBe(10);
  });

  it("persists detach and compacts the remaining sort order", async () => {
    await db.insert(productImages).values([
      { productId: otherProductId, url: `products/${otherProductId}/a.png`, sortOrder: 0 },
      { productId: otherProductId, url: `products/${otherProductId}/b.png`, sortOrder: 1 },
    ]);
    const [removed, remaining] = await db
      .select({ id: productImages.id, key: productImages.url })
      .from(productImages)
      .where(eq(productImages.productId, otherProductId))
      .orderBy(productImages.sortOrder);
    deleteSpy.mockResolvedValue(undefined);

    const response = await detachDELETE(
      request(`/api/v1/admin/products/${otherProductId}/images/${removed!.id}`, {
        method: "DELETE",
        token: adminToken,
      }),
      { params: Promise.resolve({ id: otherProductId, imageId: removed!.id }) },
    );

    expect(response.status).toBe(204);
    expect(deleteSpy).toHaveBeenCalledWith(removed!.key);
    const rows = await db
      .select({ id: productImages.id, key: productImages.url, sortOrder: productImages.sortOrder })
      .from(productImages)
      .where(eq(productImages.productId, otherProductId));
    expect(rows).toEqual([{ id: remaining!.id, key: remaining!.key, sortOrder: 0 }]);
  });

  it("serves the stable public path with a private-key lookup", async () => {
    const [image] = await db
      .select({ id: productImages.id, key: productImages.url })
      .from(productImages)
      .where(eq(productImages.productId, otherProductId))
      .limit(1);
    downloadSpy.mockResolvedValue(Buffer.from(PNG));

    const response = await publicImageGET(
      request(`/api/v1/products/${otherProductId}/images/${image!.id}`, { method: "GET" }),
      { params: Promise.resolve({ id: otherProductId, imageId: image!.id }) },
    );

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("image/png");
    expect(response.headers.get("cache-control")).toContain("public");
    expect(downloadSpy).toHaveBeenCalledWith(image!.key);
  });
});
