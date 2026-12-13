# BUNE-HERO: Support resource-backed heroes and accessible carousels

> Draft replacement for [#25](https://github.com/jtanori/bune/issues/25); retire after publication.

## Stage 2 backlog — after Lite is verified in production

This replaces the fixed hero brief. Merchants need a single feature or ordered slides.
Keep Lite's selected product or automatic top offer as the fallback. Do not block Lite on this.

Share a typed resource picker and server-side resolver with #26, not its placement or state.
Extend SettingsForm and HeroSection from docs/specs/COMPONENT-CATALOG.md. Follow ADR-035,
docs/specs/DESIGN-SYSTEM_SPEC.md and docs/guides/DESIGN-SYSTEM-CONTRIBUTING.md.

## Acceptance

- [ ] HR-01 Require `settings:manage` to search, preview, reorder, publish or reset localized slides without redeployment.
- [ ] HR-02 Select one or more specific products or other supported resources. Choose full width or the active theme's content width on desktop and mobile.
- [ ] HR-03 Store `{type, resourceId}`. Adapters handle bounded search, eligibility, suggested copy/art and current localized links. Start with products and active populated categories. Enable promotions, campaigns and offers only with real records and destinations.
- [ ] HR-04 Allow localized text, CTA, approved art and alt. Skip invalid slides. If none remain, use Lite. Show one without carousel controls. For multiple slides support keyboard, touch and reduced motion, with no forced autoplay. Keep one h1.
- [ ] HR-05 Validate permissions, IDs and media ownership on the server. No arbitrary URLs, private records or discount engine. Audit changes only, reject conflicts and distinguish post-save refresh failures.
- [ ] HR-06 Demonstrate a third test adapter without shared editor, storage or renderer changes.

## Completion

- [ ] Add adapter, PostgreSQL and anonymous en/es-MX browser tests for 0/1/many, mixed targets, both widths, rename, archive, conflicts, retries and reset.
- [ ] Use docs/guides/SANDBOX-TOOLCHAINS.md. Run `npm run doctor`; confirm disposable PostgreSQL, storage and Chromium. Run `npm run catalog:build`, `npm run catalog:check` and `npm run verify`.
- [ ] Update ADR-030 docs and settings matrix. Attach per-criterion results, service limits, responsive captures and keyboard evidence.
