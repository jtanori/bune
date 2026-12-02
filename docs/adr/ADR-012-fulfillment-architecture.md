# ADR-012: Fulfillment Architecture
- **Status:** Accepted
- **Context:** Physical goods (shipping labels) and digital goods (AI deliverables) follow different fulfillment lifecycles.
- **Decision:** Separate `Fulfillment` lifecycle from Order and Payment states. Pluggable fulfillment handlers per item type.
- **Consequences:** Orders can contain mixed items with independent fulfillment progression.
