#!/usr/bin/env python3
"""Fix 02 — SEO quick wins (GLOBAL-AUDIT §13 rows 8-10; canonical F-SEO01..03).

Idempotent patcher. Usage:
    python3 scripts/fixes/patch-seo.py [--dry-run]

Adds:
  1. `generateMetadata` to home, about, contact, faq (via buildPageMetadata).
  2. Static institutional routes to sitemap.ts.
  3. Organization + FAQPage JSON-LD on the locale layout / FAQ page.
Each step detects prior application and skips it.
"""
import pathlib
import sys

ROOT = pathlib.Path(__file__).resolve().parents[2]
DRY = "--dry-run" in sys.argv
written: list[str] = []
planned: list[str] = []
skipped: list[str] = []


def read(rel: str) -> str:
    return (ROOT / rel).read_text()


def write(rel: str, text: str, label: str) -> None:
    path = ROOT / rel
    if DRY:
        planned.append(rel)
        print(f"   + {rel}  ({label}; dry-run)")
        return
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text)
    written.append(rel)
    print(f"   + {rel}  ({label})")


def insert_after(text: str, anchor: str, addition: str) -> str | None:
    if anchor not in text:
        return None
    return text.replace(anchor, anchor + addition, 1)


# --------------------------------------------------------------------------
# 1. generateMetadata for pages lacking it (F-SEO01)
# --------------------------------------------------------------------------
PAGE_META = {
    "src/app/[locale]/page.tsx": (
        "HomePage",
        "heroTitle",
        "heroSubtitle",
        "Home",
        '""',
        "",
    ),
    "src/app/[locale]/about/page.tsx": (
        "AboutPage",
        "aboutTitle",
        "aboutSubtitle",
        "Pages",
        '"/about"',
        "about",
    ),
    "src/app/[locale]/contact/page.tsx": (
        "ContactPage",
        "contactTitle",
        "contactSubtitle",
        "Pages",
        '"/contact"',
        "contact",
    ),
    "src/app/[locale]/faq/page.tsx": (
        "FaqPage",
        "faqPageTitle",
        "faqPageSubtitle",
        "Pages",
        '"/faq"',
        "faq",
    ),
}

for rel, (fn, title_key, desc_key, ns, path_literal, _kind) in PAGE_META.items():
    text = read(rel)
    if "generateMetadata" in text:
        skipped.append(rel)
        print(f"   = {rel}  [skip: generateMetadata present]")
        continue
    body = f'''
export async function generateMetadata({{
  params,
}}: {{
  params: Promise<{{ locale: string }}>;
}}): Promise<Metadata> {{
  const {{ locale }} = await params;
  const t = await getTranslations({{ locale, namespace: "{ns}" }});
  return buildPageMetadata({{
    locale,
    path: {path_literal},
    title: t("{title_key}"),
    description: t("{desc_key}"),
  }});
}}
'''
    text = insert_after(text, 'import { getTranslations } from "next-intl/server";',
                        '\nimport type { Metadata } from "next";\nimport { buildPageMetadata } from "@/modules/seo/metadata";')
    if text is None:
        print(f"   ! {rel}: import anchor missing")
        continue
    idx = text.find(f"export default async function {fn}")
    if idx == -1:
        print(f"   ! {rel}: function anchor missing")
        continue
    text = text[:idx] + body.strip("\n") + "\n\n" + text[idx:]
    write(rel, text, f"generateMetadata for {path_literal or 'home'}")

# --------------------------------------------------------------------------
# 2. Sitemap: institutional static routes (F-SEO02)
# --------------------------------------------------------------------------
rel = "src/app/sitemap.ts"
text = read(rel)
if '"/about"' in text:
    skipped.append(rel)
    print(f"   = {rel}  [skip: static routes present]")
else:
    old = '  const staticEntries: MetadataRoute.Sitemap = ["", "/catalog"].flatMap((path) =>'
    new = (
        "  const staticEntries: MetadataRoute.Sitemap = [\n"
        '    "",\n'
        '    "/catalog",\n'
        '    "/about",\n'
        '    "/contact",\n'
        '    "/faq",\n'
        '    "/terms",\n'
        '    "/privacy",\n'
        '    "/cookies",\n'
        '    "/shipping",\n'
        '    "/refunds",\n'
        '    "/accessibility",\n'
        "  ].flatMap((path) =>"
    )
    if old not in text:
        print(f"   ! {rel}: anchor missing")
    else:
        write(rel, text.replace(old, new, 1), "institutional static routes (F-SEO02)")

    # The unit test pins the static-route count; keep it in sync with the new
    # route list (2 -> 11) so `npm run test:unit` stays green.
    test_rel = "tests/unit/seo.test.ts"
    test_text = read(test_rel)
    test_old = """    // 2 static routes x 2 locales + 2 products x 2 locales = 8 entries.
    expect(entries).toHaveLength(8);"""
    test_new = """    // 11 static routes x 2 locales + 2 products x 2 locales = 26 entries.
    // (Audit F-SEO02: institutional pages are now in the sitemap.)
    expect(entries).toHaveLength(26);
    expect(urls).toContain("https://shop.test/en/about");
    expect(urls).toContain("https://shop.test/es-MX/privacy");"""
    if test_old in test_text:
        write(test_rel, test_text.replace(test_old, test_new, 1), "sitemap count assertion")
    else:
        print(f"   = {test_rel}  [skip: count assertion already updated]")

# --------------------------------------------------------------------------
# 3. FAQPage JSON-LD (F-SEO03) — injected on the FAQ page, reusing `faqs`
# --------------------------------------------------------------------------
rel = "src/app/[locale]/faq/page.tsx"
text = read(rel)
if "FAQPage" in text:
    skipped.append(rel)
    print(f"   = {rel}  [skip: FAQPage JSON-LD present]")
else:
    text = insert_after(
        text,
        'import { toInstitutionalScreenProps } from "@/themes/screen-props";',
        '\nimport { serializeJsonLd } from "@/modules/seo/json-ld";',
    )
    if text is None:
        print(f"   ! {rel}: import anchor missing")
    else:
        anchor = "  const content = (\n    <div className=\"mx-auto max-w-4xl px-4 py-16 sm:px-6 lg:px-8\">"
        jsonld = '''  // Audit F-SEO03: FAQPage structured data, built from the rendered Q&A so it
  // can never drift from visible copy.
  const faqJsonLd = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: faqs.map((item) => ({
      "@type": "Question",
      name: item.q,
      acceptedAnswer: { "@type": "Answer", text: item.a },
    })),
  };

'''
        if anchor not in text:
            print(f"   ! {rel}: content anchor missing")
        else:
            text = text.replace(anchor, jsonld + anchor, 1)
            # Render the script before the screen (inside the returned fragment).
            ret_anchor = "  return (\n    <CommerceScreen"
            if ret_anchor in text:
                text = text.replace(
                    ret_anchor,
                    '  return (\n    <>\n      <script\n        type="application/ld+json"\n'
                    '        dangerouslySetInnerHTML={{ __html: serializeJsonLd(faqJsonLd) }}\n'
                    "      />\n      <CommerceScreen",
                    1,
                )
                # close the fragment after the CommerceScreen element
                text = text.replace("      fallback={content}\n    />\n  );\n}",
                                    "        fallback={content}\n      />\n    </>\n  );\n}", 1)
            write(rel, text, "FAQPage JSON-LD (F-SEO03)")

count = len(planned) if DRY else len(set(written))
print(f"\n   summary: {count} file(s) {'planned' if DRY else 'written'}, {len(skipped)} skipped")
