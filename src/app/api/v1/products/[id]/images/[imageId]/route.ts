import { and, eq } from "drizzle-orm";
import { db } from "@/infrastructure/db/client";
import { productImages, products } from "@/infrastructure/db/schema";
import { storageService } from "@/modules/storage/service";
import { isExternalImageUrl, productImageMimeFromKey } from "@/modules/catalog/image-upload";
import { ApiError, handleApi } from "@/app/api/v1/_lib/http";

/**
 * `GET /api/v1/products/[id]/images/[imageId]` — public, stable image bytes.
 *
 * Product images are stored as private object keys. This route is the only
 * reader-facing URL: it validates that the image belongs to the product,
 * streams the object from storage, and never exposes the bucket/key topology.
 * The path is stable, so Open Graph, JSON-LD, and the PDP can use it without
 * leaking expiring presigned URLs.
 */
export const GET = handleApi<{ id: string; imageId: string }>(async (_request, context) => {
  const { id: productId, imageId } = await context.params;

  const [image] = await db
    .select({ key: productImages.url })
    .from(productImages)
    .innerJoin(products, eq(productImages.productId, products.id))
    .where(
      and(
        eq(productImages.id, imageId),
        eq(productImages.productId, productId),
        eq(products.isArchived, false),
      ),
    )
    .limit(1);

  if (!image) {
    throw new ApiError(404, "image_not_found", "No image with that id for this product");
  }

  // A legacy external URL has no local object to stream; redirect to it.
  if (isExternalImageUrl(image.key)) {
    return Response.redirect(image.key, 302);
  }

  let bytes: Buffer;
  try {
    bytes = await storageService.downloadFile(image.key);
  } catch (error) {
    throw new ApiError(
      503,
      "storage_not_configured",
      "Object storage is unavailable, so the image cannot be read",
      { cause: error instanceof Error ? error.message : "unknown" },
    );
  }

  const contentType = productImageMimeFromKey(image.key) ?? "application/octet-stream";
  return new Response(new Uint8Array(bytes), {
    headers: {
      "content-type": contentType,
      "content-length": String(bytes.byteLength),
      "cache-control": "public, max-age=3600, stale-while-revalidate=86400",
      "x-content-type-options": "nosniff",
    },
  });
});
