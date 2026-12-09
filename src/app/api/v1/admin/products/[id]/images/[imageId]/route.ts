import { and, eq, sql } from "drizzle-orm";
import { db } from "@/infrastructure/db/client";
import { productImages, products } from "@/infrastructure/db/schema";
import { storageService } from "@/modules/storage/service";
import { ApiError, handleApi, noContent } from "@/app/api/v1/_lib/http";
import { isExternalImageUrl } from "@/modules/catalog/image-upload";
import { requireApiUser, requireCapability } from "@/app/api/v1/_lib/auth";

/**
 * `DELETE /api/v1/admin/products/[id]/images/[imageId]` — detach a saved image.
 *
 * Authorization is the same `catalog:manage` boundary as upload. The delete is
 * transactionally serialized per product with the upload path, so a concurrent
 * upload cannot reuse the slot while the sort order is compacted. The object is
 * removed first; a storage failure leaves the database row intact and reports
 * the integration state explicitly.
 */
export const DELETE = handleApi<{ id: string; imageId: string }>(async (request, context) => {
  const user = await requireApiUser(request);
  requireCapability(user, "catalog:manage");

  const { id: productId, imageId } = await context.params;

  await db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${productId}, 0))`);

    const [image] = await tx
      .select({ id: productImages.id, key: productImages.url, sortOrder: productImages.sortOrder })
      .from(productImages)
      .where(and(eq(productImages.id, imageId), eq(productImages.productId, productId)))
      .limit(1);

    if (!image) {
      throw new ApiError(404, "image_not_found", "No image with that id for this product");
    }

    // Legacy create-form rows may hold an external URL; there is no bucket
    // object to delete, but the row can still be detached.
    if (!isExternalImageUrl(image.key)) {
      try {
        await storageService.deleteFile(image.key);
      } catch (error) {
        throw new ApiError(
          503,
          "storage_not_configured",
          "Object storage is unavailable, so the image was not detached",
          { cause: error instanceof Error ? error.message : "unknown" },
        );
      }
    }

    await tx.delete(productImages).where(eq(productImages.id, image.id));
    await tx.execute(
      sql`update product_images
          set sort_order = sort_order - 1
          where product_id = ${productId} and sort_order > ${image.sortOrder}`,
    );
    await tx.update(products).set({ updatedAt: new Date() }).where(eq(products.id, productId));
  });

  return noContent();
});
