import { randomUUID } from "node:crypto";
import { z } from "zod";
import { eq, sql } from "drizzle-orm";
import { db } from "@/infrastructure/db/client";
import { productImages, products } from "@/infrastructure/db/schema";
import { catalogService } from "@/modules/catalog/service";
import { storageService } from "@/modules/storage/service";
import {
  PRODUCT_IMAGE_MAX_BYTES,
  PRODUCT_IMAGE_MAX_COUNT,
  PRODUCT_IMAGE_MAX_REQUEST_BYTES,
  PRODUCT_IMAGE_MIME_TYPES,
  ProductImageBodyTooLargeError,
  isProductImageMime,
  matchesMagicNumber,
  productImageUrl,
  productImageStorageKey,
  readBoundedRequestBytes,
} from "@/modules/catalog/image-upload";
import { ApiError, handleApi, json } from "@/app/api/v1/_lib/http";
import { requireApiUser, requireCapability } from "@/app/api/v1/_lib/auth";

/**
 * `POST /api/v1/admin/products/[id]/images` — product image upload (state 10).
 *
 * The drop zone in the admin product form posts here. Three properties make it
 * a boundary rather than a convenience endpoint:
 *
 * 1. **Capability, not UI, decides.** `catalog:manage` is re-checked on every
 *    request; hiding the form never authorized anything.
 * 2. **The server re-validates what the browser claimed.** `File.type` is
 *    advisory, so the first bytes are checked against the magic numbers of the
 *    four allowed formats before a single byte reaches storage.
 * 3. **A misconfigured object store is reported as such.** Storage failure is a
 *    `503 storage_not_configured`, never a `500`, so the operator is told the
 *    truth instead of "something went wrong" (PRODUCT-CONTRACT invariant 6).
 *
 * The upload is multipart/form-data (a browser form) or a raw body with the MIME
 * in `Content-Type`; both are accepted so the headless API and the admin form
 * share one endpoint.
 */

const AltTextSchema = z.string().max(255).optional();

export const POST = handleApi<{ id: string }>(async (request, context) => {
  const user = await requireApiUser(request);
  requireCapability(user, "catalog:manage");

  const { id: productId } = await context.params;
  const contentType = request.headers.get("content-type") ?? "";
  const multipart = contentType.includes("multipart/form-data");
  const maxBody = multipart ? PRODUCT_IMAGE_MAX_REQUEST_BYTES : PRODUCT_IMAGE_MAX_BYTES;

  let rawBody: Uint8Array;
  try {
    rawBody = await readBoundedRequestBytes(request, maxBody);
  } catch (error) {
    if (error instanceof ProductImageBodyTooLargeError) {
      throw new ApiError(
        413,
        "file_too_large",
        `Images must be ${PRODUCT_IMAGE_MAX_BYTES} bytes or smaller`,
      );
    }
    throw error;
  }

  let fileBytes: Uint8Array;
  let mime: string;
  let fileName: string;
  let altText: string | undefined;

  if (multipart) {
    let form: FormData;
    try {
      const body = rawBody.buffer.slice(
        rawBody.byteOffset,
        rawBody.byteOffset + rawBody.byteLength,
      ) as ArrayBuffer;
      form = await new Response(body, {
        headers: { "content-type": contentType },
      }).formData();
    } catch {
      throw new ApiError(400, "invalid_body", "Expected multipart form data");
    }
    const entry = form.get("file");
    if (!(entry instanceof File)) {
      throw new ApiError(400, "missing_file", "Attach the image as the `file` field");
    }
    if (entry.size > PRODUCT_IMAGE_MAX_BYTES) {
      throw new ApiError(
        413,
        "file_too_large",
        `Images must be ${PRODUCT_IMAGE_MAX_BYTES} bytes or smaller`,
      );
    }
    fileBytes = new Uint8Array(await entry.arrayBuffer());
    mime = entry.type;
    fileName = entry.name || "image";
    altText = AltTextSchema.parse(
      typeof form.get("altText") === "string" ? String(form.get("altText")) : undefined,
    );
  } else {
    mime = contentType.split(";")[0]?.trim() ?? "";
    if (rawBody.byteLength === 0) {
      throw new ApiError(400, "missing_file", "Request body is empty");
    }
    if (rawBody.byteLength > PRODUCT_IMAGE_MAX_BYTES) {
      throw new ApiError(
        413,
        "file_too_large",
        `Images must be ${PRODUCT_IMAGE_MAX_BYTES} bytes or smaller`,
      );
    }
    fileBytes = rawBody;
    fileName = "image";
    altText = AltTextSchema.parse(request.headers.get("x-alt-text") ?? undefined);
  }

  if (!isProductImageMime(mime)) {
    throw new ApiError(
      422,
      "unsupported_media_type",
      `Allowed image types: ${PRODUCT_IMAGE_MIME_TYPES.join(", ")}`,
    );
  }
  if (!matchesMagicNumber(mime, fileBytes)) {
    throw new ApiError(
      422,
      "content_type_mismatch",
      "The file contents do not match the declared image type",
    );
  }

  // A random segment, not just the timestamp: concurrent uploads of files with
  // the same name must never resolve to one key (see `productImageStorageKey`).
  const key = productImageStorageKey(productId, fileName, mime, Date.now(), randomUUID());

  const record = await db.transaction(async (tx) => {
    // The cap is a check-then-insert race without a per-product lock. Hold a
    // transaction-scoped advisory lock through upload+insert so two concurrent
    // uploads cannot both see nine rows and write sortOrder 9.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${productId}, 0))`);

    const [product] = await tx
      .select({ id: products.id })
      .from(products)
      .where(eq(products.id, productId))
      .limit(1);
    if (!product) {
      throw new ApiError(404, "product_not_found", "No product with that id");
    }

    const existing = await tx
      .select({ id: productImages.id })
      .from(productImages)
      .where(eq(productImages.productId, productId));
    if (existing.length >= PRODUCT_IMAGE_MAX_COUNT) {
      throw new ApiError(
        422,
        "image_limit_reached",
        `This product already has ${existing.length} images (limit ${PRODUCT_IMAGE_MAX_COUNT})`,
      );
    }

    try {
      await storageService.uploadFile({
        key,
        buffer: Buffer.from(fileBytes),
        contentType: mime,
      });
    } catch (error) {
      // PRODUCT-CONTRACT invariant 6: an integration reports an explicit state.
      // A dead MinIO/S3 is `not_configured`, not an anonymous 500.
      throw new ApiError(
        503,
        "storage_not_configured",
        "Object storage is unavailable, so the image was not saved",
        { cause: error instanceof Error ? error.message : "unknown" },
      );
    }

    const [inserted] = await tx
      .insert(productImages)
      .values({
        productId,
        // The column is historical; it stores the private object key. Readers
        // use the stable public path below, never this value directly.
        url: key,
        altText: altText ?? null,
        sortOrder: existing.length,
      })
      .returning();

    // Keep the product's `updatedAt` honest: the gallery changed.
    await tx.update(products).set({ updatedAt: new Date() }).where(eq(products.id, productId));
    return inserted;
  });

  if (!record) {
    throw new ApiError(500, "image_not_saved", "The image row could not be created");
  }

  return json(
    {
      data: {
        id: record.id,
        url: productImageUrl(productId, record.id, key),
        name: key.split("/").pop() ?? "image",
        altText: record.altText,
        sortOrder: record.sortOrder,
      },
    },
    { status: 201 },
  );
});

/**
 * `GET` — the gallery as the edit form needs it. Reuses the same
 * `catalogService.getProductById` graph the page uses so the two cannot diverge.
 */
export const GET = handleApi<{ id: string }>(async (request, context) => {
  const user = await requireApiUser(request);
  requireCapability(user, "catalog:manage");
  const { id } = await context.params;

  const product = await catalogService.getProductById(id);
  if (!product) {
    throw new ApiError(404, "product_not_found", "No product with that id");
  }

  return json({
    data: (product.images ?? []).map((image) => ({
      id: image.id,
      url: productImageUrl(id, image.id, image.url),
      name: image.url.split("/").pop() ?? image.url,
      altText: image.altText,
      sortOrder: image.sortOrder,
    })),
  });
});
