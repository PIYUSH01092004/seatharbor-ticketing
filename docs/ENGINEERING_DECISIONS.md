# Engineering Decisions & Trade-Offs — SeatHarbor

This document synthesizes key engineering decisions made during design and implementation, grounded directly in repository code and ADRs under [docs/adr/](file:///C:/Users/Piyush%20Gupta/Desktop/incubyte%20project/docs/adr/).

*(Updated continuously as implementation and verification proceed.)*

---

## Decision 1: Modular Monolith (`apps/api`) over Microservices
- **Problem:** Coordinate authentication, event catalog, inventory locking, booking creation, idempotency, and audit logging without data anomalies.
- **Alternatives Considered:** Separate Event, Booking, and Auth microservices with saga orchestration; single unstructured Express script.
- **Chosen Approach:** NestJS modular monolith (`auth`, `users`, `events`, `bookings`, `saved-events`, `admin`, `audit`, `health`, `prisma`).
- **Reasoning:** Booking, seat deduction, idempotency recording, and audit entry must succeed or fail atomically inside one ACID PostgreSQL transaction. A modular monolith enforces crisp code boundaries without distributed transaction latency or partial-failure complexity.
- **Trade-Offs & Limitations:** Scales vertically/horizontally against one PostgreSQL primary; extracting `events` read traffic or `audit` sink later requires introducing an outbox/message broker.

## Decision 2: PostgreSQL `ReadCommitted` + `SELECT ... FOR UPDATE` + `CHECK` Constraints
- **Problem:** Prevent overselling under 100 concurrent booking attempts for 1 remaining seat and prevent double seat restoration on concurrent cancellations.
- **Alternatives Considered:** Application-level mutex (fails across multiple API processes); Optimistic locking (`version` column) alone (high retry failure rate under 100-way hot-spot contention); `SERIALIZABLE` isolation without `FOR UPDATE` (triggers `40001` serialization failures requiring complex retry loops).
- **Chosen Approach:** PostgreSQL `ReadCommitted` transaction with `SELECT ... FROM events WHERE id = $1 FOR UPDATE` (or `bookings ... FOR UPDATE` then `events ... FOR UPDATE` on cancellation) + database `CHECK (available_seats >= 0)` and `CHECK (available_seats <= total_seats)`.
- **Reasoning:** PostgreSQL's row lock queues concurrent contenders cleanly, re-evaluates the latest committed row once the lock releases, and enforces storage-level non-negative bounds as a safety net.
- **Trade-Offs & Limitations:** Requests targeting the *same* popular event serialize sequentially on that event row. High-throughput flash sales (thousands/sec on one event) would later require partitioned seat buckets or Redis Lua/token-bucket pre-allocation backed by async settlement.

## Decision 3: Database-Backed Booking Idempotency (`BookingIdempotencyKey`)
- **Problem:** Network timeouts or user double-clicks can replay `POST /api/events/:id/book`, risking duplicate charges/bookings.
- **Alternatives Considered:** Client-only disabled button (insufficient against retries/API clients); Redis-only cache (lost on eviction, not atomic with Postgres booking creation).
- **Chosen Approach:** Table `booking_idempotency_keys` with `UNIQUE (user_id, key)` and `request_hash` (`SHA-256` of `eventId + tickets`), inserted inside the same PostgreSQL transaction as the booking.
- **Reasoning:** If a transaction fails and rolls back, no stale key remains; if it succeeds and commits, retries with the same key and payload return the saved booking snapshot without re-deducting inventory, while key reuse with a different payload fails with `409 Conflict`.
- **Trade-Offs & Limitations:** Guarantees at-most-once booking creation within PostgreSQL's durability boundary for requests carrying an `Idempotency-Key`. Cannot prevent duplicate bookings if a client generates a brand-new key per click, nor provide global distributed consensus across unrelated external payment gateways.

## Decision 4: Integer Minor Units (`Int` Cents) + Immutable Booking Price Snapshot
- **Problem:** Prevent floating-point precision drift (`19.99 * 3`) and ensure event price updates never rewrite historical booking amounts.
- **Alternatives Considered:** JS `number` floats; string `Decimal` everywhere without uniform integer math.
- **Chosen Approach:** Store `ticketPriceCents`, `unitPriceCents`, and `totalPriceCents` as PostgreSQL `INTEGER` (`>= 0`) with explicit `currency` (`"USD"`), parse input major prices via deterministic string parsing, and compute `totalPriceCents = unitPriceCents * tickets` with integer math.
- **Reasoning:** Exact integer arithmetic avoids IEEE-754 drift, keeps `CHECK` constraints simple, and stores immutable historical purchase price on `Booking`.
- **Trade-Offs & Limitations:** Fixed 2-decimal minor-unit scaling (`100` cents per USD); multi-currency zero/three-decimal currencies (e.g., JPY/BHD) would require a currency exponent table.

## Decision 5: Public Catalog Reads vs. Protected Mutations & User/Admin Routes
- **Problem:** The assessment PDF lists `Events (Protected)` yet requires an editorial landing page and discovery dashboard showing upcoming events before users register or log in.
- **Chosen Approach:** `GET /api/events`, `GET /api/events/search`, and `GET /api/events/:id` are publicly readable (returning strictly public catalog attributes, zero user/admin PII), whereas all mutations (`POST/PUT/DELETE /api/events`, `add-seats`), booking endpoints (`/book`, `/bookings/me`, `/cancel`), saved events, profile, and `/admin/*` strictly require JWT authentication and role/ownership checks.
- **Trade-Offs:** Documented explicitly in [ADR-0004](file:///C:/Users/Piyush%20Gupta/Desktop/incubyte%20project/docs/adr/0004-public-catalog-vs-protected-routes.md).

## Decision 6: Genuine PostgreSQL Locally Without Docker Installed
- **Problem:** Neither `docker` nor system `psql` is installed on the current host, yet `pg-mem`/SQLite/mocked transactions violate the persistent PostgreSQL and concurrency-proof requirements.
- **Chosen Approach:** Provide full `docker-compose.yml` (`postgres:17-alpine`) for containerized environments AND integrate `@embedded-postgres/windows-x64` (`embedded-postgres`) as an automatic local fallback runner whenever `DATABASE_URL` / `TEST_DATABASE_URL` is not pointing to an already-running PostgreSQL server.
- **Reasoning:** `embedded-postgres` executes real unmodified PostgreSQL server binaries (`initdb` + `postgres.exe`) on disk over TCP, proving real MVCC locks, SQL migrations, and `CHECK` constraints locally without mocks.

## Decision 7: Strict DTO Type Boundaries & PostgreSQL `INT4` Total Ceiling
- **Problem:** `class-transformer`'s default `@Type(() => Number)` silently coerces `true -> 1`, `null -> 0`, and `"" -> 0` before validators execute, while PostgreSQL `INTEGER` (`int4`) overflows at `2,147,483,647` cents (`$21,474,836.47`).
- **Chosen Approach:** Dedicated `StrictBodyNumber`, `StrictQueryNumber`, `StrictQueryBoolean`, `TrimString`, and `MinTrimmedLength` decorators (`apps/api/src/common/dto/transforms.ts`), paired with `MAX_INT4_CENTS` validation in `calculateBookingTotalCents` (`packages/shared/src/money.ts`).
- **Reasoning:** Eliminates silent JS truthiness coercion attacks and returns structured `400 Bad Request` (`BOOKING_TOTAL_TOO_LARGE`) errors instead of unhandled PostgreSQL SQLSTATE `22003` failures.
