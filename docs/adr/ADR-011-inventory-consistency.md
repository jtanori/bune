# ADR-011: Inventory Consistency & Concurrency
- **Status:** Accepted
- **Context:** High-concurrency checkout must prevent overselling limited-stock products.
- **Decision:** Decrement stock inside PostgreSQL transactions using `SELECT ... FOR UPDATE` row locks and non-negative constraints.
- **Consequences:** Atomic inventory decrements prevent race-condition overselling.
