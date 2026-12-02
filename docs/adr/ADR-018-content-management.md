# ADR-018: Content Management for Legal/Info Pages
- **Status:** Accepted
- **Context:** Standard pages (Privacy, Terms, Returns, About) must exist without mandating a heavy headless CMS.
- **Decision:** Localized Markdown/MDX content files rendered through safe server-side components.
- **Consequences:** High performance, Git-tracked legal text, zero external CMS dependency for core stores.
