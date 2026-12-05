#!/usr/bin/env python3
"""Fix 03 — Storefront quick wins (GLOBAL-AUDIT §13 rows 11-15).

Idempotent patcher. Usage:
    python3 scripts/fixes/patch-storefront.py [--dry-run]

  * F-S04  cart line shows `totalPriceInCents` (was unit price)
  * §3.5   empty-cart checkout redirect keeps the locale prefix
  * §2.4   "Update" (cart) and "Order Subtotal:" (checkout) routed through i18n
  * §2.4   PDP breadcrumb Home/Catalog routed through i18n
  * Adds the new keys to BOTH catalogs (en + es-MX), preserving parity.
"""
import json
import pathlib
import sys

ROOT = pathlib.Path(__file__).resolve().parents[2]
DRY = "--dry-run" in sys.argv
written: list[str] = []


def read(rel: str) -> str:
    return (ROOT / rel).read_text()


def write(rel: str, text: str, label: str) -> None:
    if DRY:
        print(f"   + {rel}  ({label}; dry-run)")
        return
    (ROOT / rel).write_text(text)
    written.append(rel)
    print(f"   + {rel}  ({label})")


def patch(rel: str, pairs: list[tuple[str, str]], label: str) -> None:
    text = read(rel)
    for old, new in pairs:
        if old not in text:
            print(f"   = {rel}  [skip: anchor not found for '{label}']")
            return
        text = text.replace(old, new, 1)
    write(rel, text, label)


# --------------------------------------------------------------------------
# 1. F-S04 — cart line total, not unit price
# --------------------------------------------------------------------------
patch(
    "src/app/[locale]/cart/page.tsx",
    [(
        "              <p className=\"mt-1 text-sm font-bold text-slate-900\">\n"
        "                {formatMoney(item.unitPriceInCents, item.currency as CurrencyCode)}\n"
        "              </p>",
        "              {/* F-S04: `totalPriceInCents` already includes per-unit option\n"
        "                  deltas × quantity (ISS-115). Showing the unit price here made\n"
        "                  the line disagree with the cart subtotal. */}\n"
        "              <p className=\"mt-1 text-sm font-bold text-slate-900\">\n"
        "                {formatMoney(item.totalPriceInCents, item.currency as CurrencyCode)}\n"
        "                {item.quantity > 1 && (\n"
        "                  <span className=\"ml-1 text-xs font-normal text-slate-500\">\n"
        "                    × {item.quantity}\n"
        "                  </span>\n"
        "                )}\n"
        "              </p>",
    )],
    "F-S04 cart line total",
)

# --------------------------------------------------------------------------
# 2. Locale-prefixed redirect for empty cart
# --------------------------------------------------------------------------
patch(
    "src/app/[locale]/checkout/page.tsx",
    [(
        '  if (!cart || cart.items.length === 0) {\n    redirect("/cart");\n  }',
        '  if (!cart || cart.items.length === 0) {\n    redirect(`/${locale}/cart`);\n  }',
    )],
    "locale-prefixed empty-cart redirect",
)

# --------------------------------------------------------------------------
# 3. i18n: cart "Update", checkout "Order Subtotal:", PDP breadcrumb
# --------------------------------------------------------------------------
patch(
    "src/app/[locale]/cart/page.tsx",
    [(
        '                  Update\n',
        '                  {t("update")}\n',
    )],
    "cart Update i18n",
)

patch(
    "src/app/[locale]/checkout/page.tsx",
    [(
        '<div className="text-sm text-slate-500">Order Subtotal:</div>',
        '<div className="text-sm text-slate-500">{t("orderSubtotal")}</div>',
    )],
    "checkout Order Subtotal i18n",
)

patch(
    "src/components/pdp/product-detail-client.tsx",
    [
        (
            '<Link href={`/${locale}`} className="hover:text-zinc-900">Home</Link>',
            '<Link href={`/${locale}`} className="hover:text-zinc-900">\n'
            '              {tNavigation("home")}\n'
            '            </Link>',
        ),
        (
            '<Link href={`/${locale}/catalog`} className="hover:text-zinc-900">Catalog</Link>',
            '<Link href={`/${locale}/catalog`} className="hover:text-zinc-900">\n'
            '              {tNavigation("catalog")}\n'
            '            </Link>',
        ),
    ],
    "PDP breadcrumb i18n",
)

# PDP needs the Navigation namespace hook.
rel = "src/components/pdp/product-detail-client.tsx"
text = read(rel)
if 'useTranslations("Navigation")' in text:
    print(f"   = {rel}  [skip: Navigation hook present]")
elif 'const tCatalog = useTranslations("Catalog");' not in text:
    print(f"   ! {rel}: hook anchor missing; add useTranslations(\"Navigation\") manually")
else:
    text = text.replace(
        'const tCatalog = useTranslations("Catalog");',
        'const tCatalog = useTranslations("Catalog");\n'
        '  const tNavigation = useTranslations("Navigation");',
        1,
    )
    write(rel, text, "PDP Navigation translations hook")

# --------------------------------------------------------------------------
# 4. Message catalogs — add keys to BOTH locales (parity is enforced by test)
# --------------------------------------------------------------------------
NEW_KEYS = {
    "Cart": {"update": ("Update quantity", "Actualizar cantidad")},
    "Checkout": {"orderSubtotal": ("Order Subtotal:", "Subtotal del pedido:")},
}

for rel, index in (("messages/en.json", 0), ("messages/es-MX.json", 1)):
    data = json.loads(read(rel))
    changed = False
    for ns, keys in NEW_KEYS.items():
        bucket = data.setdefault(ns, {})
        for key, values in keys.items():
            if key not in bucket:
                bucket[key] = values[index]
                changed = True
    if not changed:
        print(f"   = {rel}  [skip: keys present]")
        continue
    if DRY:
        print(f"   + {rel}  (i18n keys; dry-run)")
        continue
    (ROOT / rel).write_text(json.dumps(data, indent=2, ensure_ascii=False) + "\n")
    written.append(rel)
    print(f"   + {rel}  (i18n keys)")

print(f"\n   summary: {len(set(written))} file(s) written" + ("  [dry-run]" if DRY else ""))
