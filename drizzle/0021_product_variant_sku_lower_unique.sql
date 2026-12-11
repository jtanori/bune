-- migration-phase: expand
CREATE UNIQUE INDEX "idx_product_variants_sku_lower" ON "product_variants" USING btree (lower("sku"));