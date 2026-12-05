#!/usr/bin/env bash
# Fix 02 — SEO quick wins: page metadata, sitemap, JSON-LD
# Canonical findings: STOREFRONT-AUDIT F-SEO01/F-SEO02/F-SEO03 (referenced, not restated).
. "$(dirname "$0")/lib.sh"
banner "Fix 02 — SEO quick wins (metadata, sitemap, JSON-LD)"

if [ "$APPLY" -eq 1 ]; then
  run_py scripts/fixes/patch-seo.py
else
  run_py scripts/fixes/patch-seo.py --dry-run
fi

section "Verify after --apply"
info "npx tsc --noEmit"
info "npm run test:unit  (seo metadata/json-ld unit tests)"
info "curl -s localhost:3000/en/faq | grep -c FAQPage   # expect >= 1"
info "curl -s localhost:3000/sitemap.xml | grep -c '/en/about'  # expect >= 1"

summary
