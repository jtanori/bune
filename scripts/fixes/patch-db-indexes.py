#!/usr/bin/env python3
"""Fix 04 — Missing indexes (GLOBAL-AUDIT G-D02).

Idempotent patcher. Usage:
    python3 scripts/fixes/patch-db-indexes.py [--dry-run]

Adds 17 schema-level indexes to the 9 tables that had none. The SQL migration
is intentionally NOT hand-written: run `npx drizzle-kit generate` afterwards so
`drizzle/meta/_drizzle_journal.json` records the migration (a hand-written file
would be re-emitted on the next generate).

Tables are located by variable name and the index callback is inserted at that
definition's own closing `});`, so a shared anchor can never land the indexes
on the wrong table. `app_settings` is intentionally skipped (primary key only).
"""
import pathlib
import re
import sys

ROOT = pathlib.Path(__file__).resolve().parents[2]
DRY = "--dry-run" in sys.argv
SCHEMA = ROOT / "src/infrastructure/db/schema.ts"
written: list[str] = []

# (schema variable, [(index name, columns as table-field expressions)])
INDEXES: list[tuple[str, list[tuple[str, str]]]] = [
    ("adminAuditLog", [
        ("idx_admin_audit_log_created", "table.createdAt"),
        ("idx_admin_audit_log_entity", "table.entityType, table.entityId"),
        ("idx_admin_audit_log_actor", "table.actorUserId"),
    ]),
    ("categories", [
        ("idx_categories_parent", "table.parentId"),
        ("idx_categories_active_sort", "table.isActive, table.sortOrder"),
    ]),
    ("productImages", [
        ("idx_product_images_product_sort", "table.productId, table.sortOrder"),
    ]),
    ("deliverables", [
        ("idx_deliverables_order", "table.orderId"),
        ("idx_deliverables_user", "table.userId"),
    ]),
    ("collaboratorProfiles", [
        ("idx_collaborator_profiles_accepting", "table.isAcceptingBookings"),
    ]),
    ("collaboratorAvailability", [
        ("idx_collab_availability_collab_day", "table.collaboratorId, table.dayOfWeek"),
    ]),
    ("availabilityExceptions", [
        ("idx_availability_exceptions_collab_start", "table.collaboratorId, table.startsAt"),
    ]),
    ("bookingConfigs", [
        ("idx_booking_configs_collaborator", "table.collaboratorId"),
    ]),
    ("bookings", [
        ("idx_bookings_user", "table.userId"),
        ("idx_bookings_customer_email", "table.customerEmail"),
        ("idx_bookings_collaborator_start", "table.collaboratorId, table.scheduledStartAt"),
        ("idx_bookings_status_start", "table.status, table.scheduledStartAt"),
        ("idx_bookings_order", "table.orderId"),
    ]),
]

# app_settings is a single-row key/value table keyed by primary key — no index needed.
SKIPPED_TABLES = {"appSettings": "primary-key lookups only"}


def insert_indexes(text: str, var: str, decls: list[tuple[str, str]]) -> tuple[str | None, str]:
    """Insert an index callback into the pgTable(`var`) definition."""
    start = text.find(f"export const {var} = pgTable(")
    if start == -1:
        return None, f"table `{var}` not found"
    close = "\n});"
    end = text.find(close, start)
    if end == -1:
        return None, f"closing `}});` for `{var}` not found"
    new_decls = [d for d in decls if d[0] not in text]
    if not new_decls:
        return text, "already indexed"
    body = ",\n".join(
        f'    index("{name}").on({cols})' for name, cols in new_decls
    )
    # `end` points at the "\n});" that closes the *columns object*; the object
    # must be closed before the index callback starts, so emit "  }," first.
    head = text[:end].rstrip()
    if not head.endswith(","):
        head += ","
    # Replace the whole `\n});` close: columns object, index callback, call close.
    tail = text[end + len(close):]
    rebuilt = (
        head
        + "\n  },\n  (table) => [\n"
        + body
        + ",\n  ],\n);"
        + tail
    )
    return rebuilt, f"{len(new_decls)} index(es)"


text = SCHEMA.read_text()
if "idx_bookings_status_start" in text:
    print("   = src/infrastructure/db/schema.ts  [skip: audit indexes already present]")
else:
    for var, decls in INDEXES:
        updated, note = insert_indexes(text, var, decls)
        if updated is None:
            print(f"   ! {var}: {note} — patch by hand")
            continue
        text = updated
        print(f"   ~ {var}: {note}")
    if DRY:
        print(f"   + src/infrastructure/db/schema.ts  ({len(INDEXES)} tables / 17 indexes; dry-run)")
    else:
        SCHEMA.write_text(text)
        written.append("src/infrastructure/db/schema.ts")
        print("   + src/infrastructure/db/schema.ts")

for var, why in SKIPPED_TABLES.items():
    print(f"   = {var}: skipped ({why})")

print(
    "   i migration step (journal consistency required):\n"
    "       npx drizzle-kit generate        # writes drizzle/0008_*.sql + snapshot\n"
    "       # then prepend the phase marker to the new file:\n"
    "       sed -i '1i -- migration-phase: expand' drizzle/0008_*.sql"
)

print(f"\n   summary: {len(written)} file(s) written" + ("  [dry-run]" if DRY else ""))
