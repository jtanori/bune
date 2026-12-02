# ADR-010: Payment Provider Abstraction
- **Status:** Accepted
- **Context:** Multi-provider baseline required (Stripe and Conekta). Webhook security is critical.
- **Decision:** Unified `PaymentProvider` interface. Orders marked `paid` solely upon verified webhook signature receipt.
- **Consequences:** Adding new gateways requires implementing the adapter interface without touching order orchestration.
