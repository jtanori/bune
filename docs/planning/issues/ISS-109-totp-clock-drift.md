# ISS-109: TOTP clock-drift tolerance

- **Status**: Done
- **Epic**: `EPIC-010`
- **Priority**: P2
- **Subsystem**: `src/modules/identity/totp.ts`

## Problem

Strict single-window verification fails for users whose device clock is a few seconds off.

## Scope

Accept the RFC 6238 norm: verify the current counter with ±1 step tolerance, constant-time compare.

## Acceptance Criteria

- [x] Previous-step code passes; next-step code passes; ±2 steps fail.
- [x] Unit tests cover drift in both directions.
- [x] malformed/non-numeric input rejected.
