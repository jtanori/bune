# ADR-008: Cart and Guest Checkout
- **Status:** Accepted
- **Context:** Support seamless shopping for anonymous visitors and authenticated customers.
- **Decision:** Anonymous visitors receive an encrypted session cart cookie. On login, guest items automatically merge with user's DB cart.
- **Consequences:** High conversion for guest users while maintaining state persistence upon account creation.
