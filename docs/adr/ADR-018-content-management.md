# ADR-018: Content Management for Legal/Info Pages

- **Status:** Superseded by ADR-032 for legal/compliance documents; remains valid for static informational pages.
- **Context:** Standard pages (Privacy, Terms, Returns, About) must exist without mandating a heavy headless CMS.
- **Decision:** Localized Markdown/MDX content files rendered through safe server-side components for informational pages. Legal identity and legal/compliance documents move to the DB-backed owner-managed model in ADR-032.
- **Consequences:** High performance, Git-tracked informational text, zero external CMS dependency for core stores. Legal text is no longer Git-only: it is versioned, owner-editable, and audited in the database.

- **Implementation boundary (ISS-125):** The six legal routes now use the
  DB-backed registry/read path in `src/modules/compliance/` and
  `LegalDocumentPage`; `db:seed:legal` inserts bilingual drafts. Informational
  pages remain outside that model. See `docs/domains/compliance.md`.
