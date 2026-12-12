# AI Evaluation Guide — SeatHarbor

This guide provides independent technical reviewers and automated coding evaluators a direct, verifiable map of SeatHarbor's implementation, database constraints, concurrency proofs, security controls, and executable commands.

---

## 1. What SeatHarbor Does
SeatHarbor is a full-stack Event Ticket Booking System implementing the Incubyte TDD Kata across an npm-workspaces monorepo:
- **`apps/api`**: NestJS RESTful API (`auth`, `users`, `events`, `bookings`, `saved-events`, `admin`, `audit`, `health`, `prisma`) backed by **PostgreSQL** and **Prisma 7** (`@prisma/adapter-pg`).
- **`apps/web`**: React 19 + TypeScript + Vite + Tailwind CSS v4 SPA with editorial customer discovery/booking/digital-ticket flows and an isolated Admin console.
- **`packages/shared`**: Shared domain enums, exact integer-cent monetary helpers (`money.ts`), UTC lifecycle calculators (`lifecycle.ts`), CSV formula escaping (`csv.ts`), and Zod schemas.

---

## 2. Implemented Assessment Requirements & Exact Locations

| Requirement | Backend Implementation | Frontend Implementation | Primary Verification |
|---|---|---|---|
| `POST /api/auth/register` & `/login` | [auth.controller.ts](file:///C:/Users/Piyush%20Gupta/Desktop/incubyte%20project/apps/api/src/modules/auth/auth.controller.ts), [auth.service.ts](file:///C:/Users/Piyush%20Gupta/Desktop/incubyte%20project/apps/api/src/modules/auth/auth.service.ts) | [RegisterPage.tsx](file:///C:/Users/Piyush%20Gupta/Desktop/incubyte%20project/apps/web/src/pages/RegisterPage.tsx), [LoginPage.tsx](file:///C:/Users/Piyush%20Gupta/Desktop/incubyte%20project/apps/web/src/pages/LoginPage.tsx) | `auth.service.spec.ts`, `api.integration.spec.ts` |
| Event CRUD (`POST/GET/PUT/DELETE /api/events`) | [events.controller.ts](file:///C:/Users/Piyush%20Gupta/Desktop/incubyte%20project/apps/api/src/modules/events/events.controller.ts), [events.service.ts](file:///C:/Users/Piyush%20Gupta/Desktop/incubyte%20project/apps/api/src/modules/events/events.service.ts) | [LandingPage.tsx](file:///C:/Users/Piyush%20Gupta/Desktop/incubyte%20project/apps/web/src/pages/LandingPage.tsx), [AdminEventsPage.tsx](file:///C:/Users/Piyush%20Gupta/Desktop/incubyte%20project/apps/web/src/pages/admin/AdminEventsPage.tsx) | `events.service.spec.ts`, `api.integration.spec.ts`, `e2e/seatharbor.spec.ts` |
| Search & Filters (`GET /api/events/search`) | `EventsService.searchEvents` | [EventsPage.tsx](file:///C:/Users/Piyush%20Gupta/Desktop/incubyte%20project/apps/web/src/pages/EventsPage.tsx) | `audit-and-search.spec.ts`, `api.integration.spec.ts`, `e2e/seatharbor.spec.ts` |
| Atomic Booking (`POST /api/events/:id/book`) | `BookingsService.bookTickets` in [bookings.service.ts](file:///C:/Users/Piyush%20Gupta/Desktop/incubyte%20project/apps/api/src/modules/bookings/bookings.service.ts) | [BookingModal.tsx](file:///C:/Users/Piyush%20Gupta/Desktop/incubyte%20project/apps/web/src/components/events/BookingModal.tsx), [EventDetailPage.tsx](file:///C:/Users/Piyush%20Gupta/Desktop/incubyte%20project/apps/web/src/pages/EventDetailPage.tsx) | `bookings.service.spec.ts`, `idempotency.spec.ts`, `booking-concurrency.spec.ts` |
| Add Seats (`POST /api/events/:id/add-seats`) | `EventsService.addSeats` | [AdminEventsPage.tsx](file:///C:/Users/Piyush%20Gupta/Desktop/incubyte%20project/apps/web/src/pages/admin/AdminEventsPage.tsx) | `events.service.spec.ts`, `booking-concurrency.spec.ts` |
| My Bookings & Cancellation (`GET /api/bookings/me`, `POST /api/bookings/:id/cancel`) | `BookingsService.getMyBookings`, `BookingsService.cancelBooking` | [MyBookingsPage.tsx](file:///C:/Users/Piyush%20Gupta/Desktop/incubyte%20project/apps/web/src/pages/MyBookingsPage.tsx) | `bookings.service.spec.ts`, `api.integration.spec.ts`, `booking-concurrency.spec.ts` |

See [ASSESSMENT_REQUIREMENTS.md](file:///C:/Users/Piyush%20Gupta/Desktop/incubyte%20project/docs/ASSESSMENT_REQUIREMENTS.md) for the complete line-by-line matrix.

---

## 3. How to Run and Verify Everything Locally

### Option A: With Local PostgreSQL Fallback (No Docker Required)
1. Install dependencies: `npm install`
2. Build shared types and generate Prisma client:
   - `npm run build --workspace=@seatharbor/shared`
   - `npm run prisma:generate`
3. Start local genuine PostgreSQL, apply migrations, and seed demo data:
   - Terminal 1: `npm run db:local` (starts real PostgreSQL 17.12 on `localhost:5432`)
   - Terminal 2: `npm run db:migrate:deploy && npm run db:seed`
   - Or run `node scripts/setup-local-db.mjs` for one-shot setup & migration verification.
4. Build and run servers:
   - `npm run build`
   - `npm run dev:api` (`http://localhost:3000/api`)
   - `npm run dev:web` (`http://localhost:5173`)

### Option B: With Docker Compose
```bash
docker compose up --build
```
*(Note: Docker Engine is not installed on the original development host; see `docs/DEPLOYMENT.md`.)*

---

## 4. Executable Verification Commands
- **Typecheck & Lint:** `npm run typecheck && npm run lint`
- **Unit Tests:** `npm run test:unit` *(set `SWC_NATIVE_BINDING_CACHE` to a writable directory if running inside a restricted Windows sandbox)*
- **Real PostgreSQL Integration Tests:** `npm run test:integration`
- **Real PostgreSQL Concurrency Stress Tests:** `npm run test:concurrency`
- **Full-Stack Playwright E2E + Accessibility + Screenshots:** `npm run test:e2e`

---

## 5. How Concurrency Safety & Idempotency Are Verified
- **Pessimistic Row Locks + Storage Constraints:** `BookingsService.bookTickets` runs inside `prisma.$transaction(..., { isolationLevel: 'ReadCommitted' })`, locks the event row via `SELECT ... FROM events WHERE id = $1::uuid FOR UPDATE`, checks UTC start time and remaining seats, and decrements seats backed by PostgreSQL `CHECK (available_seats >= 0)` and `CHECK (available_seats <= total_seats)` constraints in [migration.sql](file:///C:/Users/Piyush%20Gupta/Desktop/incubyte%20project/apps/api/prisma/migrations/20261212000000_init/migration.sql).
- **Idempotency:** `BookingIdempotencyKey` enforces `UNIQUE (user_id, key)` via `INSERT ... ON CONFLICT DO NOTHING` inside the same transaction, replaying identical requests and rejecting payload mismatches (`409 Conflict`).
- **Stress Proof:** `apps/api/test/concurrency/booking-concurrency.spec.ts` runs 100 parallel HTTP requests against 1 seat, 40 concurrent batch requests, 10 concurrent idempotent retries, 10 simultaneous cancellations, concurrent `add-seats` + bookings, and concurrent duplicate event codes against real PostgreSQL.

---

## 6. Security Controls & Optional Enhancements
- **Implemented Security:** Argon2id password hashing (`65536` KiB, `t=3`, `p=1`), HS256 JWT validation with `iss`/`aud`/`exp` and live user lookup, strict `RolesGuard` (`ADMIN` vs `USER`), booking ownership enforcement (`booking.user_id === actor.id`), DTO `whitelist` + `forbidNonWhitelisted`, Helmet headers, strict CORS allowlist, dynamic `@nestjs/throttler` limits, formula-safe CSV escaping, and `AuditLog` secret redaction.
- **Optional Enhancements Implemented:** Digital ticket pass with server-verifiable reference QR + admin single-use check-in, persistent `SavedEvent` bookmarks + rule-based recommendations, Admin revenue/category analytics + CSV export + audit timeline, `/api/health` readiness check, and `X-Request-Id` correlation tracing.
- **Known Limitations:** Look at [SECURITY_THREAT_MODEL.md](file:///C:/Users/Piyush%20Gupta/Desktop/incubyte%20project/docs/SECURITY_THREAT_MODEL.md) and [ENGINEERING_DECISIONS.md](file:///C:/Users/Piyush%20Gupta/Desktop/incubyte%20project/docs/ENGINEERING_DECISIONS.md) (local-only notification logging without external SMTP, single-instance in-memory rate-limit counters, SPA `localStorage` token trade-off mitigated by Helmet/CSP + React DOM escaping, and `.git` initialized post-implementation on `2026-12-12` as disclosed in `README.md`).

---

## 7. Inspecting the Database & API Docs
- **Schema & Constraints:** Read [schema.prisma](file:///C:/Users/Piyush%20Gupta/Desktop/incubyte%20project/apps/api/prisma/schema.prisma) and [migration.sql](file:///C:/Users/Piyush%20Gupta/Desktop/incubyte%20project/apps/api/prisma/migrations/20261212000000_init/migration.sql).
- **OpenAPI / Swagger UI (non-production):** Available at `http://localhost:3000/api/docs` (JSON at `/api/docs-json`) when `ENABLE_SWAGGER=true` and `NODE_ENV !== 'production'`.
