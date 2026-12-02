# ADR-009: Order Lifecycle and Snapshots
- **Status:** Accepted
- **Context:** Order history must remain immutable even if products, prices, or store addresses change later.
- **Decision:** `order_items` stores frozen point-in-time snapshots of product name, variant title, unit price, and SKU at checkout.
- **Consequences:** Past receipts are permanently auditable and decoupled from future catalog edits.
