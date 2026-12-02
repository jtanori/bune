# ADR-007: Money and Pricing Representation
- **Status:** Accepted
- **Context:** Floating-point arithmetic causes rounding errors in financial transactions.
- **Decision:** Store all prices and totals as integer minor units (e.g., cents in integer type). Explicit ISO-4217 currency codes (e.g., `USD`, `MXN`).
- **Consequences:** All totals, discounts, taxes calculated via integer arithmetic on the server.
