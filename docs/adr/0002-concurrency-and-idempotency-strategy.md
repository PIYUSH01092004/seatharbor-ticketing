# ADR-0002: Concurrency Control and Booking Idempotency Strategy

- **Status:** Accepted
- **Date:** 2026-12-12

## Context
Simultaneous booking requests targeting scarce inventory (e.g., 100 requests for 1 remaining seat), concurrent duplicate retries, and concurrent cancellation requests must never oversell, produce negative inventory, create duplicate bookings for the same idempotency key, or restore seats twice.

## Decision
1. Execute `book`, `addSeats`, and `cancel` inside Prisma interactive transactions at PostgreSQL `ReadCommitted` isolation using explicit row-level pessimistic locking (`SELECT ... FOR UPDATE`).
2. Enforce storage-level `CHECK` constraints (`available_seats >= 0`, `available_seats <= total_seats`, `ticket_count >= 1`).
3. Persist idempotency state in `booking_idempotency_keys` (`UNIQUE (user_id, key)`) with a `SHA-256` payload hash inside the same transaction as the booking.

## Alternatives Considered
1. **Application mutex:** Breaks across multiple Node processes/containers.
2. **Optimistic locking (`version` column) alone:** Under 100-way contention for 1 seat, 99 callers would fail or enter retry storms unnecessarily; `FOR UPDATE` queues cleanly at PostgreSQL.
3. **`SERIALIZABLE` isolation without `FOR UPDATE`:** Raises `40001` serialization failures under contention, requiring retry plumbing.

## Consequences
- Guarantees deterministic serialization per event/booking row with zero overselling or double restoration.
- Reusing an `Idempotency-Key` with the identical payload returns the original booking; reusing it with a changed payload raises `409 Conflict`.
- Transaction failures roll back any uncommitted idempotency record automatically.
