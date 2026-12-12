# ADR-0003: Monetary Representation in Integer Minor Units (Cents)

- **Status:** Accepted
- **Date:** 2026-12-12

## Context
Ticket prices (`ticketPrice`), booking unit price snapshots (`unitPrice`), and totals (`totalPrice`) must be immune to IEEE-754 floating-point drift and price-mutation leaks.

## Decision
Store all monetary values as non-negative PostgreSQL integers representing minor units (`ticket_price_cents`, `unit_price_cents`, `total_price_cents`) alongside an explicit `currency` (`"USD"`), perform all multiplication in integer arithmetic (`unitPriceCents * ticketCount`), and expose both major decimal numbers and integer cents in JSON DTOs.

## Alternatives Considered
1. **JavaScript `number` floats:** Unsafe (`19.99 * 3 === 59.97000000000001`).
2. **`Decimal` everywhere without minor-unit integers:** Adds runtime dependency friction across shared frontend/backend DTOs when integer cents work uniformly across PostgreSQL, TypeScript, and React.

## Consequences
- Exact financial totals and clean PostgreSQL `CHECK (... >= 0)` rules.
- Assumes 2-decimal currencies (`100` minor units per major unit); documented as an explicit limitation if multi-exponent currencies (JPY/BHD) are added later.
