-- migration-phase: expand
CREATE INDEX "idx_admin_audit_log_created" ON "admin_audit_log" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "idx_admin_audit_log_entity" ON "admin_audit_log" USING btree ("entity_type","entity_id");--> statement-breakpoint
CREATE INDEX "idx_admin_audit_log_actor" ON "admin_audit_log" USING btree ("actor_user_id");--> statement-breakpoint
CREATE INDEX "idx_availability_exceptions_collab_start" ON "availability_exceptions" USING btree ("collaborator_id","starts_at");--> statement-breakpoint
CREATE INDEX "idx_booking_configs_collaborator" ON "booking_configs" USING btree ("collaborator_id");--> statement-breakpoint
CREATE INDEX "idx_bookings_user" ON "bookings" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "idx_bookings_customer_email" ON "bookings" USING btree ("customer_email");--> statement-breakpoint
CREATE INDEX "idx_bookings_collaborator_start" ON "bookings" USING btree ("collaborator_id","scheduled_start_at");--> statement-breakpoint
CREATE INDEX "idx_bookings_status_start" ON "bookings" USING btree ("status","scheduled_start_at");--> statement-breakpoint
CREATE INDEX "idx_bookings_order" ON "bookings" USING btree ("order_id");--> statement-breakpoint
CREATE INDEX "idx_categories_parent" ON "categories" USING btree ("parent_id");--> statement-breakpoint
CREATE INDEX "idx_categories_active_sort" ON "categories" USING btree ("is_active","sort_order");--> statement-breakpoint
CREATE INDEX "idx_collab_availability_collab_day" ON "collaborator_availability" USING btree ("collaborator_id","day_of_week");--> statement-breakpoint
CREATE INDEX "idx_collaborator_profiles_accepting" ON "collaborator_profiles" USING btree ("is_accepting_bookings");--> statement-breakpoint
CREATE INDEX "idx_deliverables_order" ON "deliverables" USING btree ("order_id");--> statement-breakpoint
CREATE INDEX "idx_deliverables_user" ON "deliverables" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "idx_product_images_product_sort" ON "product_images" USING btree ("product_id","sort_order");