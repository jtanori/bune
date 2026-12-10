/**
 * Advisory-lock key shared by contact claim creation and the rollback guard.
 *
 * Claim-creating transactions take `pg_advisory_xact_lock_shared`; the rollback
 * guard takes the same key with `pg_advisory_lock` in exclusive mode across the
 * claim check and the Vercel promotion handoff. No new claim can start while a
 * pre-claim build is being promoted.
 */
export const CONTACT_DELIVERY_LOCK_KEY = 734001;

/**
 * Stored in `app_settings.configuration`. Rollback sets this before promotion
 * and leaves it set until a claim-aware build is live, so a queued submission
 * cannot create a claim that the promoted pre-claim build would ignore.
 */
export const CONTACT_DELIVERY_FREEZE_KEY = "contact.deliveryFreeze";

/** Identifies the rollback that set the freeze; a stale thaw must not clear a newer one. */
export const CONTACT_DELIVERY_FREEZE_GENERATION_KEY = "contact.deliveryFreezeGeneration";

/** Durable promotion intent, readable without the runner's state file. */
export const CONTACT_DELIVERY_FREEZE_TARGET_KEY = "contact.deliveryFreezeTarget";
export const CONTACT_DELIVERY_FREEZE_STATUS_KEY = "contact.deliveryFreezeStatus";
