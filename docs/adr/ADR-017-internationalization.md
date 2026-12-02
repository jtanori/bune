# ADR-017: Internationalization (i18n)
- **Status:** Accepted
- **Context:** Storefront must be multilingual with localized routing, dates, and number formats from day one.
- **Decision:** `next-intl` with JSON catalogs per locale (`en`, `es-MX`). Currency format is explicit and decoupled from locale.
- **Consequences:** Locale routing (`/[locale]/...`) is handled via middleware; missing translation keys are detected during build.
