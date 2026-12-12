# System Architecture — SeatHarbor

## 1. Architectural Style: Modular Monolith
SeatHarbor is structured as an npm-workspaces TypeScript monorepo containing:
- `apps/api`: NestJS RESTful backend organized as a **modular monolith** with strict module boundaries and shared domain primitives.
- `apps/web`: React + Vite + Tailwind CSS v4 Single Page Application.
- `packages/shared`: Framework-agnostic TypeScript types, enums, monetary utilities, and Zod validation schemas shared between frontend and backend where appropriate.

Microservices are intentionally avoided (`ADR-0001`): all booking, inventory, and idempotency operations share single-database ACID boundaries in PostgreSQL, eliminating distributed 2PC complexity while keeping modules cleanly decoupled for future extraction if scale demands.

---

## 2. High-Level Architecture Diagram

```mermaid
flowchart LR
    Browser["React SPA (apps/web)\nTailwind v4 · TanStack Query · RHF + Zod"]
    API["NestJS API (apps/api)\nHelmet · CORS · Throttler · Correlation ID · ValidationPipe"]
    PG[("PostgreSQL 17\nACID · Row Locks (FOR UPDATE) · CHECK Constraints")]

    Browser -->|"HTTPS/HTTP JSON + Bearer JWT + Idempotency-Key"| API
    API -->|"Prisma 7 + @prisma/adapter-pg + pg Pool"| PG
```

---

## 3. Backend Module Boundaries (`apps/api/src/modules/`)

```mermaid
flowchart TD
    Auth["auth\nRegister, Login, JWT Strategy & Guards"]
    Users["users\nProfile Lookup & User Persistence"]
    Events["events\nCatalog, Search/Filters, Admin CRUD & Seat Additions"]
    Bookings["bookings\nAtomic Booking, Idempotency, Cancellation, Digital Pass & Check-in"]
    Saved["saved-events\nUser Bookmarks & Category Affinity Recommendations"]
    Admin["admin\nAnalytics, Revenue, Audit Log, CSV Export"]
    Audit["audit\nAppend-Only Audit Writer & Redaction"]
    Health["health\nLiveness & PostgreSQL Readiness"]
    Prisma["prisma\nPostgreSQL Pool & Client Lifecycle"]

    Auth --> Users
    Auth --> Audit
    Events --> Audit
    Bookings --> Events
    Bookings --> Audit
    Saved --> Events
    Admin --> Events
    Admin --> Bookings
    Admin --> Audit
    Users --> Prisma
    Events --> Prisma
    Bookings --> Prisma
    Saved --> Prisma
    Audit --> Prisma
    Health --> Prisma
```

### Boundary Rules
1. **Controllers** handle HTTP parsing, DTO validation, auth/role guards, response shaping, and OpenAPI decorators only — zero SQL or business logic.
2. **Domain / Service layer** owns invariant enforcement (unique event codes, integer tickets, UTC start-time checks, snapshot pricing, ownership checks, atomic transaction boundaries).
3. **Database invariants** enforce non-negative seats (`CHECK`), unique event codes (`UNIQUE`), idempotency key uniqueness (`UNIQUE(user_id, key)`), and restricted deletes (`ON DELETE RESTRICT` on bookings) as a second line of defense beneath application logic.

---

## 4. Concurrency-Safe Booking & Cancellation Flow

```mermaid
sequenceDiagram
    actor User
    participant API as BookingsService
    participant PG as PostgreSQL (ReadCommitted)

    User->>API: POST /api/events/:id/book {tickets: 2} + Idempotency-Key
    API->>PG: BEGIN TRANSACTION
    alt Idempotency-Key present
        API->>PG: INSERT BookingIdempotencyKey (ON CONFLICT DO NOTHING)
        alt Conflict (already exists)
            API->>PG: SELECT existing key record
            alt Payload hash differs
                API-->>User: 409 Conflict (Payload mismatch)
            else Completed earlier
                API-->>User: 200/201 Existing Booking Snapshot
            end
        end
    end
    API->>PG: SELECT * FROM events WHERE id = $1 FOR UPDATE
    PG-->>API: Exclusive Row Lock acquired (others queue)
    API->>API: Check status == PUBLISHED, startsAt > UTC now, availableSeats >= tickets
    alt Invariant violated
        API->>PG: ROLLBACK (also rolls back uncommitted idempotency record)
        API-->>User: 400 / 409 Clear validation error
    else Valid
        API->>API: Compute totalPriceCents = unitPriceCents * tickets (integer math)
        API->>PG: UPDATE events SET available_seats = available_seats - tickets
        API->>PG: INSERT booking (unit_price_cents, total_price_cents, CONFIRMED)
        API->>PG: UPDATE BookingIdempotencyKey with bookingId + response snapshot
        API->>PG: INSERT AuditLog
        API->>PG: COMMIT (releases row lock)
        API-->>User: 201 Created (Booking + Reference)
    end
```

### Deadlock Prevention
- `book` locks `BookingIdempotencyKey` (unique tuple) -> `Event` row -> inserts new `Booking`.
- `addSeats` locks `Event` row only.
- `cancel` locks `Booking` row (`FOR UPDATE`) -> checks ownership & `CONFIRMED` -> locks `Event` row (`FOR UPDATE`) -> checks `startsAt > now` -> updates `Booking` (`CANCELLED`) & restores `Event.availableSeats`.
- Because `book` and `addSeats` never acquire locks on existing `Booking` rows, no lock-ordering cycle exists between `book`, `addSeats`, and `cancel`.

---

## 5. Request Pipeline & Cross-Cutting Controls
1. **Correlation ID Middleware:** Reads `X-Request-Id` (if safe alphanumeric/UUID) or generates a UUID v4; attaches to response header and structured NestJS `Logger` + audit entries.
2. **Security Headers & CORS:** Helmet headers + explicit CORS origin allowlist.
3. **Rate Limiting:** Global `@nestjs/throttler` baseline plus stricter throttling on `/api/auth/login` and `/api/auth/register`.
4. **Validation & Serialization:** Global `ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true })`; sensitive fields (`passwordHash`) excluded at query projection & entity serialization layers.
5. **Centralized Exception Filter:** Normalizes NestJS `HttpException`, Prisma `P2002` (unique violation), `P2025` (not found), and PostgreSQL `23514` (`CHECK` violation) into consistent JSON error envelopes without leaking stack traces or SQL internals.

---

## 6. Frontend Architecture (`apps/web`)
- **Routing:** Public routes (`/`, `/events`, `/events/:id`, `/login`, `/register`, `*` 404), authenticated customer routes (`/bookings`, `/tickets/:reference`, `/saved`, `/profile`), and admin-only route group (`/admin`, `/admin/events`, `/admin/bookings`, `/admin/audit`).
- **State Separation:**
  - Server state: TanStack Query (`events`, `eventDetail`, `myBookings`, `adminOverview`, `savedEvents`).
  - Auth state: React Context synced with `sessionStorage`/`localStorage` JWT + `/api/auth/me` verification on boot (note XSS risks and CSP mitigation documented in `SECURITY_THREAT_MODEL.md`).
  - Form state: React Hook Form + `@hookform/resolvers/zod`.
- **Design System:** Custom editorial tokens and Tailwind CSS v4 theme styling in `apps/web/src/styles/index.css` (warm stone/ivory canvas `#FAF9F6`, crisp card surface `#FFFFFF`, ink charcoal `#111318`, subtle hairline borders `#E5E7EB`, refined cobalt/indigo primary `#1D4ED8`, semantic emerald/amber/crimson status accents, `Inter` + `Instrument Serif` / system display stack, tabular numerals for pricing & seat counts).
