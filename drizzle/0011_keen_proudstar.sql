-- migration-phase: expand
-- Admin browse-list indexes for the bounded-offset policy (ISS-217 / #144,
-- ADR-039). Each index was measured with EXPLAIN (ANALYZE, BUFFERS) against a
-- 1,000,000-row disposable database before it was added here; see the #144
-- evidence comment and scripts/bench/README.md.
CREATE INDEX "idx_bookings_start_id" ON "bookings" USING btree ("scheduled_start_at","id");--> statement-breakpoint
CREATE INDEX "idx_contact_messages_status_created_id" ON "contact_messages" USING btree ("status","created_at","id");--> statement-breakpoint
CREATE INDEX "idx_deliverables_created_id" ON "deliverables" USING btree ("created_at","id");--> statement-breakpoint
CREATE INDEX "idx_jobs_created_id" ON "jobs" USING btree ("created_at","id");--> statement-breakpoint
CREATE INDEX "idx_jobs_status_created_id" ON "jobs" USING btree ("status","created_at","id");--> statement-breakpoint
CREATE INDEX "idx_newsletter_created_id" ON "newsletter_subscribers" USING btree ("created_at","id");--> statement-breakpoint
CREATE INDEX "idx_orders_created_id" ON "orders" USING btree ("created_at","id");--> statement-breakpoint
CREATE INDEX "idx_orders_status_created_id" ON "orders" USING btree ("status","created_at","id");--> statement-breakpoint
CREATE INDEX "idx_product_variants_sku_id" ON "product_variants" USING btree ("sku","id");--> statement-breakpoint
CREATE INDEX "idx_products_created_id" ON "products" USING btree ("created_at","id");--> statement-breakpoint
CREATE INDEX "idx_products_type_created_id" ON "products" USING btree ("product_type","created_at","id");--> statement-breakpoint
CREATE INDEX "idx_users_created_id" ON "users" USING btree ("created_at","id");--> statement-breakpoint
CREATE INDEX "idx_users_role_created_id" ON "users" USING btree ("role","created_at","id");