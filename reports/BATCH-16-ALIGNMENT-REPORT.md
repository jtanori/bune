# Batch 16b / 16c — Alignment Report

Status: **not integrated.** Batch 16a is applied and the repository is green at that point
(`typecheck` 0, unit 19, integration 18 files / 34 tests, build, E2E 7/7). 16b's residue was
reverted and the 4 files it overwrote were restored.

Evidence base: `npx tsc --noEmit` against 16b as written produced **28 errors** across 5 files
(13 `modules/booking/service.ts`, 8 `scripts/seed.ts`, 3 `tests/integration/booking-engine.test.ts`,
2 `app/api/admin/products/route.ts`, 2 `app/[locale]/products/[slug]/page.tsx`).

The divergence is **not naming drift** — 16b/16c implement a different schema shape for the booking
domain and assume a different product/inventory and cart/checkout model than the one this repository
uses. Below is exactly what differs, so it can be aligned deliberately.

---

## 1. Schema vs. what 16b/16c code expects

`src/infrastructure/db/schema.ts` (migrated via `drizzle/0001_tearful_hellcat.sql`) is the source of
truth (ADR-029). Batch 16a's columns were derived from its DDL; 16b/16c were written against a
different design.

### collaborator_profiles
| Current schema | 16b/16c expects |
|---|---|
| `isAcceptingBookings` | `isActive` |

tsc: `seed.ts(101,48)` — *"`isActive` does not exist … Did you mean `isAcceptingBookings`?"*

### collaborator_availability
| Current schema | 16b/16c expects |
|---|---|
| `collaboratorId` → users(id) | `collaboratorProfileId` → collaborator_profiles(id) |
| `dayOfWeek`, `startMinutes`, `endMinutes` (recurring weekly window) | `scheduledStartAt`, `scheduledEndAt` (concrete window), `timezone` |

tsc: `booking/service.ts(120–127)` — `scheduledStartAt`, `scheduledEndAt`, `timezone`,
`collaboratorProfileId` all "do not exist". This is a **semantic** difference: ours is a weekly
recurrence model; theirs stores explicit datetime windows plus a timezone column.

### availability_exceptions
| Current schema | 16b/16c expects |
|---|---|
| `collaboratorId` | `collaboratorProfileId` |
| `startsAt`, `endsAt` | `startDate`, `endDate` |
| `type` ('blocked'/'open'), `reason` | `isUnavailable` (boolean), `overrideStartTime`, `overrideEndTime` |

tsc: `booking/service.ts(134–141)`.

### booking_configs
| Current schema | 16b/16c expects |
|---|---|
| `variantId` | `productVariantId` |

tsc: `booking/service.ts(252,32)`.

### bookings
| Current schema | 16b/16c expects |
|---|---|
| `collaboratorId` | `collaboratorUserId` |
| `scheduledStartAt`, `scheduledEndAt` | `startTime`, `endTime` |

tsc: `booking/service.ts(165,166,293,294,332,333,387,388)`; 38 occurrences of
`collaboratorUserId` in 16b and 37 in 16c.

### products / product_variants (core commerce model)
| Current schema | 16b/16c expects |
|---|---|
| `product_variants.name` | `product_variants.title` |
| `inventory_levels.{total,available,reserved}_stock` (separate table) | `product_variants.inventoryQuantity` |
| `products.product_type` (added by 16a) | same — this one matches |

tsc: `products/[slug]/page.tsx(40,42)`, `seed.ts(92,111,142,187,197,203,213)`.
`booking-engine.test.ts` fails on inserts for the same reason (3 errors).

---

## 2. Application-layer mismatches (independent of column names)

1. **16b replaces `src/app/actions/commerce.ts`** with a `checkoutAction` that:
   - expects a `items` JSON FormData field, but the actual checkout page posts address fields
     (`email`, `fullName`, `line1`, `city`, `state`, `postalCode`, `country`) to `handleCheckout`;
   - writes `orders.paymentProvider`, `orders.paymentIntentId` (**columns do not exist**);
   - uses `currentUser.userId` (our `getCurrentUser()` returns `{ id, email, role }`);
   - inserts `order_items` without the NOT NULL snapshot fields (`productTitle`, `variantName`, `sku`);
   - updates `productVariants.inventoryQuantity` (no such column; inventory lives in `inventory_levels`).
   It also **removes** `addToCartAction`, `updateCartItemAction`, `removeCartItemAction`, which the
   mounted cart provider imports.

2. **Duplicate cart provider.** 16b adds `src/components/cart/cart-provider.tsx` with a different API
   (`addItem(item): void`, `openCart`) and its PDP form imports that module — but the layout mounts
   `src/providers/cart-provider.tsx` (`addItem(input): Promise<void>`, `openCartDrawer`). The form
   would throw `useCart must be used within CartProvider`, and its client-only cart means the
   server-authoritative cart read by the checkout page stays empty.

3. **Catalogs written to `src/messages/en.json` / `es-MX.json`.** i18n loads `messages/*.json`
   (`src/i18n/request.ts`). The new `Booking`, `Collaborator`, `Home`, `Pages` namespaces would be
   invisible to the app and to `tests/unit/i18n.test.ts`.

4. **`scripts/seed.ts` imports `hashPassword` from `../src/modules/auth/service`**, which exports only
   `SESSION_COOKIE_NAME`, `CurrentUser`, `getCurrentUser`. The real implementation is in
   `src/modules/identity/password.ts`.

5. **16c** rewrites the same booking modules with the same assumptions (2 `collaboratorProfileId`,
   37 `collaboratorUserId`, 4 `startDate`/`endDate`/`isUnavailable`, 23 `timezone`), so it inherits
   every schema blocker above. Its own additions (`verify.sh` 6 gates, `init-git.sh`, booking
   jobs/email/jitsi/state-machine) are otherwise structurally sound.

**Downstream impact:** `batch-17.sh` (24 booking references) and `batch-18-19.sh` (4) will remain
blocked until this domain is aligned.

---

## 3. Two ways to align (pick one, then 16b/16c + 17 can proceed)

### Option A — port 16b/16c onto the current (16a) schema
Keeps ADR-029 and the existing commerce model. Changes are confined to the booking feature:

- `modules/booking/service.ts` (+ tests): map availability to `dayOfWeek/startMinutes/endMinutes`
  and exceptions to `startsAt/endsAt/type`; use `collaboratorId`, `variantId`,
  `scheduledStartAt/scheduledEndAt`, `isAcceptingBookings`.
- `modules/booking/slots.ts` + slot picker: compute slots from weekly windows; keep an explicit
  timezone field on `collaborator_profiles` if needed.
- `products/[slug]/page.tsx`, `add-to-cart-form.tsx`: `variant.name`, inventory via
  `inventory_levels.availableStock`.
- `scripts/seed.ts`: `variant.name`, inventory-level inserts, `hashPassword` from `identity/password`.
- Drop 16b's `commerce.ts` replacement; keep the existing checkout action. Booking metadata must be
  attached to the server cart (e.g. order item snapshot or a `booking_intents` row) rather than a
  client-only cart.
- Catalogs → `messages/*.json`.

### Option B — adopt 16b/16c's model
Change the database and the 16a collaborators code to match them:

- `collaborator_availability`: `collaboratorProfileId`, `scheduledStartAt/EndAt`, `timezone`
  (replaces weekly minutes).
- `availability_exceptions`: `collaboratorProfileId`, `startDate/EndDate`, `isUnavailable`,
  `overrideStartTime/EndTime`.
- `bookings`: `collaboratorUserId`, `startTime`, `endTime`; `booking_configs.productVariantId`.
- `product_variants.title` and `product_variants.inventoryQuantity` (or keep `inventory_levels` and
  add compatibility columns/views).
- Update 16a's `collaborators/service.ts`, portal actions, admin pages and the existing PDP/seed.
  Larger blast radius; touches working commerce code and existing tests.

**Recommendation:** Option A. It preserves the verified commerce model and the migration workflow,
and limits the rewrite to the booking feature.

---

## 4. How to reproduce

```bash
# 16b as supplied (before alignment) fails at gate 1
npx tsc --noEmit            # 28 errors across 5 files (list above)
```

## 5. Current repository state

- 16a applied; `schema.ts` has the 5 booking tables + `products.product_type`,
  `orders.assigned_to_user_id`; migration `0001_tearful_hellcat.sql` applied.
- 16b's 8 new files removed; 4 overwritten files restored; catalogs and `seed.ts` restored.
- Last full gate run (16a): typecheck ✓ · lint ✓ · unit 19 ✓ · integration 34 ✓ · build ✓ · E2E 7/7 ✓.
- Uncommitted at time of writing (14/15/16a work).
