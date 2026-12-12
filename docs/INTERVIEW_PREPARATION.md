# Technical Interview Preparation Guide — SeatHarbor

This document prepares the developer to walk through SeatHarbor's architecture, transaction boundaries, database schema, security controls, TDD workflow, and AI verification decisions directly against the codebase.

---

## 1. Core Architectural Walkthroughs (Grounded in Source Code)

### Q1. Why did you choose a modular monolith over microservices?
- SeatHarbor manages tightly coupled transactional invariants: booking creation (`bookings`), inventory locking (`events`), idempotency tracking (`booking_idempotency_keys`), and append-only audit logging (`audit_logs`) must succeed or roll back in **one ACID PostgreSQL transaction** (`apps/api/src/modules/bookings/bookings.service.ts`).
- Splitting these into microservices would force distributed sagas or two-phase commits for zero domain benefit at a single-venue/event-commerce scale, increasing operational complexity and failure modes.
- Instead, NestJS modules under `apps/api/src/modules/` isolate HTTP controllers, DTOs, services, and mappers cleanly behind module boundaries (`auth`, `users`, `events`, `bookings`, `saved-events`, `admin`, `audit`, `health`, `prisma`), leaving future read-scaling or worker extraction straightforward.

### Q2. Why PostgreSQL instead of SQLite or in-memory state?
- The assessment prohibits in-memory stores for the application database, and true concurrency correctness depends on persistent row-level locking (`SELECT ... FOR UPDATE`), relational foreign-key protection (`ON DELETE RESTRICT`), `CHECK` constraints (`available_seats >= 0`, `available_seats <= total_seats`), functional case-insensitive unique indexing (`UPPER(event_code)`), and transactional atomicity.
- Every integration and concurrency proof runs against genuine **PostgreSQL 17.12** (`docker-compose.yml` uses `postgres:17-alpine`; local Windows host fallback uses real `postgres.exe` via `embedded-postgres` in `scripts/pg-helper.mjs`).

### Q3. Walk me through a booking request from React UI to PostgreSQL commit.
1. **Customer Selection (`apps/web/src/components/events/BookingModal.tsx`):** `BookingModalBody` generates one client UUID `idempotencyKey` per checkout dialog open, queries live seat availability via TanStack Query (`['event', event.id]`), validates positive integer quantities inline against `availableSeats` and `MAX_INT4_CENTS`, and renders a review step clearly labeled as a confirmation flow without real payment collection.
2. **HTTP Request (`apps/web/src/lib/api.ts`):** Sends `POST /api/events/:id/book` with `Authorization: Bearer <token>`, `Idempotency-Key: <uuid>`, and `{ tickets }`.
3. **NestJS Guard & Validation (`apps/api/src/modules/bookings/bookings.controller.ts` & `dto/bookings.dto.ts`):** `ParseUUIDPipe` validates `:id`; `JwtAuthGuard` verifies signature (`HS256`), `iss`, `aud`, and `exp`; global `ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true })` pairs with `@StrictBodyNumber()` to reject booleans, `null`, floats (`1.5`), and mass-assignment fields before entering the service.
4. **Database Transaction (`apps/api/src/modules/bookings/bookings.service.ts`):** Opens `prisma.$transaction(..., { isolationLevel: 'ReadCommitted', maxWait: 5000, timeout: 10000 })`:
   - First acquires a pessimistic row lock: `SELECT ... FROM events WHERE id = $1::uuid FOR UPDATE`. Missing events exit immediately with `404 EVENT_NOT_FOUND`.
   - Processes `Idempotency-Key`: purges expired `(user_id, key)` rows where `expires_at <= now`, executes `INSERT ... ON CONFLICT (user_id, key) DO NOTHING RETURNING id`, handles payload hash conflicts (`409 IDEMPOTENCY_KEY_CONFLICT`), handles in-progress keys (`409 IDEMPOTENCY_IN_PROGRESS`), or hydrates live status on safe replay (`idempotentReplay: true`).
   - Validates `event.status === 'PUBLISHED'`, `event.starts_at > now`, `event.available_seats >= tickets`, and exact integer total `calculateBookingTotalCents(unitPriceCents, tickets)`.
   - Decrements `events.availableSeats`, inserts `Booking` (with retryable 48-bit `SH-...` reference), stores `booking_idempotency_keys.response_body` + `booking_id`, and writes `AuditLog` in the same transaction.

### Q4. How does SeatHarbor prevent overselling under 100 simultaneous requests for 1 ticket?
- Under `ReadCommitted`, two concurrent transactions wait at `SELECT ... FROM events WHERE id = ... FOR UPDATE`.
- PostgreSQL grants the exclusive row lock to Request #1, updates `available_seats` from `1` to `0`, commits, and releases the lock.
- Request #2 then acquires the lock and re-reads the newly committed row (`available_seats = 0`) per PostgreSQL `ReadCommitted` row-lock re-evaluation semantics, immediately failing the `available_seats < tickets` check with `409 Conflict` (`INSUFFICIENT_SEATS`).
- As a defense-in-depth safety net at the storage engine layer, `apps/api/prisma/migrations/20261212000000_init/migration.sql` enforces `CHECK (available_seats >= 0)` and `CHECK (available_seats <= total_seats)`.

### Q5. How does cancellation avoid double inventory restoration and unauthorized access?
- `BookingsService.cancelBooking` (`apps/api/src/modules/bookings/bookings.service.ts`) opens a transaction and locks the target booking row first (`SELECT ... FROM bookings WHERE id = $1::uuid FOR UPDATE`).
- It verifies ownership strictly from the verified JWT subject (`booking.user_id === actor.id`, returning `403 FORBIDDEN_BOOKING_ACCESS` otherwise), blocks already cancelled (`409 BOOKING_ALREADY_CANCELLED`) or checked-in (`409 TICKET_ALREADY_CHECKED_IN`) bookings, locks the parent `events` row (`FOR UPDATE`), verifies server UTC `event.starts_at > now` (`409 EVENT_ALREADY_STARTED`), marks `status = 'CANCELLED'`, increments `available_seats`, and writes an `AuditLog` atomically.
- Under 10 simultaneous cancel requests, only the first lock holder commits `'CANCELLED'`; the remaining 9 see `booking.status === 'CANCELLED'` and abort without incrementing inventory.

### Q6. How do you preserve original purchase prices when event prices change?
- All monetary values are stored in integer minor units (`Int` USD cents in PostgreSQL) and calculated using exact integer multiplication in `@seatharbor/shared` (`parseMajorPriceToCents`, `calculateBookingTotalCents`, `centsToMajorAmount`).
- At booking creation, `Booking` copies `unitPriceCents = event.ticket_price_cents` and `totalPriceCents = unitPriceCents * tickets`.
- `EventsService.updateEvent` only updates `events.ticket_price_cents`; no `Booking` row or join overrides past prices (`bookings.mapper.ts` exposes snapshot `unitPrice`/`totalPrice` separately from `event.currentTicketPrice`).

### Q7. How are authentication, passwords, and authorization hardened?
- **Passwords:** `AuthService.hashPassword` uses `argon2` (`argon2id`, 64 MiB memory, `timeCost: 3`, `parallelism: 1`). Login runs `argon2.verify` even against a dummy Argon2id hash when an email does not exist, eliminating timing side-channel user enumeration.
- **JWT:** `AuthModule` requires `JWT_SECRET` length `>= 32` characters at boot and pins `HS256`, `issuer`, and `audience` (`apps/api/src/modules/auth/strategies/jwt.strategy.ts`).
- **Authorization:** Role guards (`@Roles('ADMIN')` + `RolesGuard`) protect all admin endpoints server-side; object ownership (`booking.userId === actor.id` or `ADMIN` on ticket lookup) enforces BOLA protection.
- **Input & Transport Hardening:** `@StrictBodyNumber()` / `@StrictQueryBoolean()` reject JSON coercion tricks (`{ tickets: true }` -> `400`), `TrimString()` rejects whitespace-only registrations, Helmet headers + explicit CORS allowlist + `@nestjs/throttler` protect API routes, and `escapeCsvCell` neutralizes spreadsheet formula injection (`^[=+\-@\t\r\n]`, `\s+[=+\-@]`).

### Q8. How did Red-Green-Refactor TDD shape the implementation?
- Shared pure domain helpers (`packages/shared/src/money.ts`, `lifecycle.ts`, `csv.ts`, `schemas.ts`) and core service specs (`apps/api/test/unit/*.spec.ts`) defined invariants (money bounds, UTC start boundaries, idempotency payload conflicts, snapshot preservation) alongside real PostgreSQL integration and contention suites (`api.integration.spec.ts`, `booking-concurrency.spec.ts`).
- When independent adversarial reviews exposed edge defects (such as `Idempotency-Key` running before `Event` existence check, `@Type(() => Number)` coercing `true` to `1`, or `INT4` overflow on high-value multi-ticket purchases), automated failing integration/unit scenarios were added against real code and resolved systematically.

### Q9. What trade-offs and known limitations exist in the current implementation?
- **Public Catalog Read Policy (`ADR-0004`):** `GET /api/events`, `GET /api/events/search`, and `GET /api/events/:id` allow unauthenticated read access (strictly public catalog fields) so the editorial landing and discovery pages work for guests before login, whereas all mutations, bookings, saved events, tickets, and `/admin/*` require valid JWT authentication.
- **Single-Instance Throttler & Notifications:** Rate limiting uses NestJS in-memory storage (Redis adapter needed for horizontal scaling), and email notifications emit structured local logs rather than integrating an external SMTP/provider API without credentials.
- **50k Row CSV Export Cap:** `AdminService.exportBookingsCsv` uses a bounded query (`take: 50_000`); multi-million-row exports at higher scale should switch to PostgreSQL cursor streaming.
- **What would change at higher scale:** Move rate limiting & idempotency coordination onto Redis + cursor-stream exports, introduce read replicas for catalog search with indexed `pg_trgm` full-text search (never caching mutable `availableSeats` in a stale cache), and swap SPA `localStorage` tokens for `HttpOnly; Secure; SameSite=Lax` cookies with CSRF double-submit tokens.

---

## 2. Practical Interview Walkthrough Exercise

Ask yourself (or have an interviewer prompt you) to perform and explain these three live trace exercises using the exact files:
1. **Trace a Concurrent Purchase Collision:** Open `apps/api/src/modules/bookings/bookings.service.ts` (`bookTickets`) alongside `apps/api/test/concurrency/booking-concurrency.spec.ts` (`Scenario 1`), trace how two requests block at `SELECT ... FROM events WHERE id = $1::uuid FOR UPDATE`, and show which PostgreSQL `CHECK` constraint in `apps/api/prisma/migrations/20261212000000_init/migration.sql` serves as the storage-level last line of defense.
2. **Trace Price Snapshot Immutability:** Open `apps/api/src/modules/events/events.service.ts` (`updateEvent`) and `apps/api/src/modules/bookings/bookings.mapper.ts`, showing why changing `ticket_price_cents` on `events` leaves `bookings.unit_price_cents` and `bookings.total_price_cents` untouched, verified by integration test #3 in `apps/api/test/integration/api.integration.spec.ts`.
3. **Explain the Type-Coercion & Focus-Trap Remediations:** Show `apps/api/src/common/dto/transforms.ts` (`StrictBodyNumber`) vs `class-transformer` `@Type(() => Number)`, and `apps/web/src/components/ui/Dialog.tsx` (`onCloseRef` isolating `keydown`/focus initialization from parent re-renders).
