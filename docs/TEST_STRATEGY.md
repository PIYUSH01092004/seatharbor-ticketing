# Test Strategy — SeatHarbor

## 1. Core Testing Philosophy
Testing drives design via **Red-Green-Refactor TDD**:
1. **Red:** Write failing specification tests defining expected invariants and edge cases before business logic exists.
2. **Green:** Implement minimum clean domain/service logic until tests pass.
3. **Refactor:** Extract helpers, tighten types/validation, and confirm tests remain green.

**Non-Negotiable Guarantee Rule:**
- Database-backed integration, idempotency, constraint, and concurrency proofs MUST run against a **genuine PostgreSQL server** (external `TEST_DATABASE_URL` when supplied, or local real `postgres.exe` managed via `embedded-postgres` on disk). Never use `pg-mem`, SQLite, or mocked Prisma clients as evidence of concurrency safety.

---

## 2. Test Layers & Scope

### Layer 1: Unit Tests (`npm run test:unit`)
- **Tool:** Vitest (`unplugin-swc` for NestJS metadata + `react-dom/server` `renderToStaticMarkup` for UI component rendering checks).
- **Targets:**
  - Monetary parser & arithmetic (`parseMajorPriceToCents`, integer multiplication, overflow/rounding edge cases).
  - Event code normalization & category alias resolution (`concerts` <-> `CONCERT`, `theater` <-> `THEATRE`).
  - Domain lifecycle calculator (`UPCOMING`, `STARTED`, `COMPLETED`, `CANCELLED`, `isBookable`, `canCancel`).
  - Auth service: registration validation, password hash verification (`Argon2id`), JWT payload shaping, role exclusion.
  - Events service: duplicate event code rejection, update validation, delete policy when bookings exist.
  - Bookings service: ticket integer bounds (`>= 1`, whole number), insufficient seats, past event rejection, total price calculation, price snapshot immutability, cancellation ownership, duplicate cancellation rejection, inventory restoration.
  - CSV export sanitizer (neutralizing `=`, `+`, `-`, `@` formula injection).

### Layer 2: API + Real PostgreSQL Integration Tests (`npm run test:integration`)
- **Tool:** Vitest + Supertest + NestJS `Test.createTestingModule` + Real PostgreSQL (`prisma migrate deploy`).
- **Targets:**
  - Full HTTP pipeline (`ValidationPipe`, `JwtAuthGuard`, `RolesGuard`, `ThrottlerGuard`, `GlobalExceptionFilter`, correlation IDs).
  - Auth flows: register, duplicate email `409`, mass-assignment `role: "ADMIN"` rejected `400`, invalid credentials `401`, invalid/expired/tampered JWT `401`.
  - RBAC: customer calling `POST/PUT/DELETE /api/events`, `POST /api/events/:id/add-seats`, `/api/admin/*` returns `403 Forbidden`.
  - BOLA / Ownership: User B attempting `POST /api/bookings/:id/cancel` or `GET /api/bookings/reference/:ref` on User A's booking returns `403`.
  - Search & Filters: `name`, `venue`, `category`, `dateFrom/dateTo`, `minPrice/maxPrice`, combined filters, case-insensitive partial search, `includePast`, pagination limits (`limit <= 50`).
  - PostgreSQL constraints directly tested: negative `available_seats` blocked by `CHECK`, `available_seats > total_seats` blocked by `CHECK`, duplicate `event_code` blocked by `UNIQUE`, `ON DELETE RESTRICT` preventing orphaned bookings, transaction rollback on injected failure leaving zero partial mutations.
  - Price snapshot immutability: Book at `$50.00`, admin updates event price to `$90.00`, verify `GET /api/bookings/me` still shows `$50.00` unit / `$100.00` total.
  - Audit trail creation & protection (non-admin cannot read `/api/admin/audit-logs`).

### Layer 3: Real PostgreSQL Concurrency Stress Tests (`npm run test:concurrency`)
- **Tool:** Dedicated Vitest + Supertest/HTTP runner against real PostgreSQL with real connection pooling.
- **Explicit Scenarios:**
  1. **100-vs-1 Contention:** 1 event with `availableSeats = 1`, 100 parallel `Promise.all` `POST /api/events/:id/book` requests (`tickets: 1`). Verify **exactly 1** succeeds (`201`), **99** reject (`409`), final `availableSeats === 0`, total confirmed bookings in DB === `1`.
  2. **100-vs-10 Batch Contention:** Event with `10` seats, 50 concurrent requests asking for `1..3` seats each. Verify `SUM(confirmed ticket_count) + availableSeats === totalSeats`, `availableSeats >= 0`.
  3. **Concurrent Duplicate Idempotency Retries:** 10 parallel requests with identical `(userId, Idempotency-Key)` and identical payload. Verify **exactly 1** booking row created, inventory deducted once, all successful/replayed responses return the same booking ID/reference.
  4. **Idempotency Key Payload Mismatch:** Reusing same `Idempotency-Key` with `{ "tickets": 3 }` after `{ "tickets": 1 }` returns `409 Conflict` without creating a second booking.
  5. **Concurrent Double Cancellation:** 10 simultaneous `POST /api/bookings/:id/cancel` requests on one booking (`tickets: 3`). Verify **exactly 1** returns `200`, remaining return `409`, and inventory increases by **exactly 3** (never 6 or 30).
  6. **Concurrent `add-seats` + `book`:** Admin adds seats simultaneously with 30 concurrent booking requests; final `totalSeats - availableSeats === SUM(confirmed tickets)`.
  7. **Concurrent Duplicate Event Code Creation:** 10 concurrent admin `POST /api/events` with same `eventCode`; **exactly 1** succeeds (`201`), **9** fail cleanly (`409`).
- **Metrics Reported in `reports/TEST_REPORT.md`:** Total requests, succeeded count, rejected count, final DB inventory, invariant violation count (`0`).

### Layer 4: Browser End-to-End Tests (`npm run test:e2e`)
- **Tool:** Playwright against running NestJS API + Vite/built React SPA + real PostgreSQL.
- **Customer Journey:** Register -> Login -> Discover event -> Search & multi-filter -> Open event details -> Book tickets -> Confirm & view Digital Ticket -> View My Bookings -> Cancel permitted booking -> Verify available seats restored on event page.
- **Admin Journey:** Admin login -> Create event -> Edit event -> Add seats -> Search events -> View booking overview & analytics -> Audit log -> Delete unbooked event (and verify delete protection on event with bookings).
- **Negative / Edge Cases:** Invalid login error, customer blocked from `/admin`, sold-out event disables Book button, past event disables Book button, invalid quantity validation, double-submit prevention, page refresh persistence, empty search state, 404 route.
- **Responsive & Visual Checkpoints:** Desktop (`1440x900`), Tablet (`768x1024`), Mobile (`375x812`) with zero horizontal overflow checks and screenshot capture into `screenshots/`.

---

## 3. Isolation & Determinism Rules
- Every test file truncates tables cleanly (`TRUNCATE TABLE ... RESTART IDENTITY CASCADE`) in deterministic setup hooks or isolates unique data per run.
- Clock dependency injected (`ClockService`) and server-time boundaries tested cleanly with real future/past UTC timestamps.
- No skipped failing tests; any environment limitation (e.g., Docker absent on host) is documented explicitly.
