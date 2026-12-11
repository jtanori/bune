-- migration-phase: expand
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM product_variants GROUP BY lower(sku) HAVING count(*) > 1) THEN
    RAISE EXCEPTION 'product_variants contains case-insensitive SKU duplicates; resolve them before applying 0021';
  END IF;
  IF EXISTS (SELECT 1 FROM product_variants WHERE sku <> btrim(sku)) THEN
    RAISE EXCEPTION 'product_variants contains SKUs with leading/trailing whitespace; trim them before applying 0021';
  END IF;
END $$;--> statement-breakpoint
CREATE UNIQUE INDEX "idx_product_variants_sku_lower" ON "product_variants" USING btree (lower("sku"));
