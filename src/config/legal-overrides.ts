import type { LegalOverrides } from "@/modules/compliance/types";

/**
 * Draft seed/fallback copy keyed by document -> pack -> locale. For example:
 * { refunds: { base: { en: { title: "Returns and cancellations" } } } }
 * Existing database rows always win; overrides can never mark a draft published.
 */
export const legalOverrides: LegalOverrides = {};
