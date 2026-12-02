# ADR-016: Design Tokens and Theme Architecture
- **Status:** Accepted
- **Context:** UI must be easily brandable without hardcoding decorative hex colors or arbitrary spacing.
- **Decision:** Tailwind CSS configured with semantic CSS variable tokens (`--background`, `--foreground`, `--primary`, etc.).
- **Consequences:** Stores customize appearance by editing CSS variable values in `globals.css` or theme config.
