# SeatHarbor — Event Discovery & Concurrency-Safe Digital Ticketing

**Repository:** [github.com/PIYUSH01092004/seatharbor-ticketing](https://github.com/PIYUSH01092004/seatharbor-ticketing)

SeatHarbor is a full-stack Event Ticket Booking System engineered for the **Incubyte TDD Assessment** using **Node.js (`v24.15.0`)**, **TypeScript (`strict: true`)**, **NestJS 12**, **Prisma ORM 7**, **PostgreSQL 17**, **React 19**, **Tailwind CSS v4**, and **Playwright**.

Rather than a basic CRUD demo, SeatHarbor enforces booking correctness and concurrency safety at the PostgreSQL transaction and constraint layer (`SELECT ... FOR UPDATE`, SQL `CHECK` constraints, `ON DELETE RESTRICT`, database-backed `BookingIdempotencyKey` deduplication, integer minor-unit USD cent snapshots, and an append-only redacted `AuditLog`) paired with an editorial customer discovery experience and an isolated Admin Operations Console.

---

## Table of Contents

1. [What SeatHarbor Does (Features Overview)](#what-seatharbor-does-features-overview)
2. [Application Screenshots](#application-screenshots)
3. [System Architecture & Tech Stack](#system-architecture--tech-stack)
4. [Database Schema, Concurrency & Invariants](#database-schema-concurrency--invariants)
5. [Security Controls & Business Rules](#security-controls--business-rules)
6. [REST API Reference](#rest-api-reference)
7. [Frontend Routes & User Journeys](#frontend-routes--user-journeys)
8. [Prerequisites & Local Setup (No Docker Required on Windows)](#prerequisites--local-setup-no-docker-required-on-windows)
9. [Docker Compose Setup](#docker-compose-setup)
10. [Deploying on Render (+ Free Neon PostgreSQL)](#deploying-on-render--free-neon-postgresql)
11. [Environment Variables](#environment-variables)
12. [Automated Verification & Concurrency Proofs](#automated-verification--concurrency-proofs)
13. [Documentation & Evidence Index](#documentation--evidence-index)
14. [Known Limitations & Submission Disclosures](#known-limitations--submission-disclosures)
15. [My AI Usage](#my-ai-usage)

---

## What SeatHarbor Does (Features Overview)

### Customer Experience
- **Editorial Landing & Discovery:** Browse upcoming events across `CONCERT`, `CONFERENCE`, `SPORTS`, and `THEATRE`, with featured events, categories, and live search.
- **Multi-Filter Live Catalog:** Filter by keyword (`q`), event `name`, `venue`, `category`, calendar date range (`dateFrom` / `dateTo`), price range (`minPrice` / `maxPrice`), availability (`onlyAvailable`), past-event inclusion (`includePast`), sorting, and pagination synced with URL query parameters.
- **Multi-Step Concurrency-Safe Booking Flow:** Live availability verification, strict whole-number ticket validation, review step, confirmation modal with backend-generated `BookingReference` and `Idempotency-Key` duplicate-submission protection, and disabled booking CTAs on sold-out, started, or cancelled events.
- **Verifiable Digital Ticket Pass:** Printable/inspectable digital ticket view with booking reference, event details, holder name, status, and QR code resolving to a server-verified `/api/bookings/reference/:reference` record.
- **My Bookings & Cancellation:** View personal bookings with exact historical purchase prices, server-computed `canCancel` eligibility, and single-step atomic cancellation restoring seat inventory.
- **Saved Events & Transparent Recommendations:** Persistent PostgreSQL event bookmarks (`/saved`) and rule-based category-affinity recommendations (`/api/saved-events/recommendations`) without external AI calls.

### Administrator Operations Console (`/admin`)
- **Live PostgreSQL Overview (`/admin`):** Real-time KPI cards, category revenue breakdown, and booking status distribution computed directly via PostgreSQL SQL/CTE queries.
- **Event & Seat Management (`/admin/events`):** Create, edit, and safely delete unbooked events (`CONFLICT 409 EVENT_HAS_BOOKINGS` protects booked records), toggle event cancellation, and atomically increment capacity via `POST /api/events/:id/add-seats`.
- **Bookings Ledger & Safe CSV Export (`/admin/bookings`):** Search/filter all customer bookings and export CSV reports protected against spreadsheet formula injection (`=`, `+`, `-`, `@`, newlines, leading whitespace).
- **Immutable Audit Timeline (`/admin/audit`):** Search and filter `AuditLog` entries (`USER_REGISTERED`, `EVENT_CREATED`, `EVENT_UPDATED`, `SEATS_ADDED`, `BOOKING_CREATED`, `BOOKING_CANCELLED`, `BOOKING_CHECKED_IN`, etc.) with sensitive fields automatically redacted.
- **Ticket Check-In Verification:** Single-use admin check-in validation via `POST /api/bookings/reference/:reference/check-in`.

---

## Application Screenshots

| Landing Page (Desktop) | Mobile Responsive (`375px`) | Filtered Event Discovery |
|---|---|---|
| ![Landing Desktop](screenshots/01-landing-desktop.png) | ![Landing Mobile](screenshots/02-landing-mobile.png) | ![Discovery Filtered](screenshots/03-events-discovery-filtered.png) |

| Booking Confirmation Modal | Verifiable Digital Ticket Pass | My Bookings & Cancellation |
|---|---|---|
| ![Booking Confirmed](screenshots/04-booking-confirmed-modal.png) | ![Digital Ticket Pass](screenshots/05-digital-ticket-pass.png) | ![My Bookings](screenshots/06-my-bookings.png) |

| Admin Overview Analytics | Admin Events & Seat Inventory | Admin Audit Timeline |
|---|---|---|
| ![Admin Overview](screenshots/07-admin-overview.png) | ![Admin Events](screenshots/08-admin-events.png) | ![Admin Audit](screenshots/09-admin-audit.png) |

---

## System Architecture & Tech Stack

SeatHarbor is organized as an **npm-workspaces modular monolith** so domain rules stay isolated while booking, seat locking, idempotency, and audit logging execute inside a single PostgreSQL ACID boundary:

```text
seatharbor-ticketing/
├── apps/
│   ├── api/                 # NestJS 12 REST API + Prisma 7 + PostgreSQL 17
│   │   ├── prisma/          # schema.prisma + SQL migrations (CHECK constraints & functional indexes)
│   │   ├── src/modules/     # auth, users, events, bookings, saved-events, admin, audit, health, prisma
│   │   └── test/            # unit, real-PG integration, and 100-vs-1 concurrency specs
│   └── web/                 # React 19 + TypeScript + Vite 8 + Tailwind CSS v4 SPA
│       ├── public/images/   # SVG event category illustrations
│       ├── src/             # routes, components, API client, TanStack Query, RHF + Zod
│       ├── nginx.conf       # /api/ reverse proxy + security headers + SPA fallback
│       └── test/            # SSR/component verification specs
├── packages/shared/         # Shared domain enums, integer cents math, lifecycle rules, CSV escaping, Zod schemas
├── e2e/                     # Playwright Chromium E2E journeys + @axe-core/playwright WCAG checks
├── scripts/                 # Local embedded-postgres (`17.12`) runner, DB setup/seed, E2E orchestrator
├── docs/                    # Architecture, ADRs (0001-0006), API contract, threat model, interview guide
├── reports/                 # Test report, independent audits (Part B & Part E), evidence index, scorecard
├── prompts/                 # Unedited raw AI conversation logs
└── docker-compose.yml       # PostgreSQL 17 Alpine + API + Nginx SPA container stack
```

### Module Responsibilities (`apps/api/src/modules/`)
- **`auth`**: User registration, login, Argon2id hashing + constant-time unknown-email verification, HS256 JWT strategy (`JwtStrategy` re-queries DB user per request).
- **`users`**: User lookup and persistence without leaking `passwordHash`.
- **`events`**: Upcoming event catalog, multi-filter search, case-insensitive `eventCode` normalization & collision handling, atomic `addSeats`, guarded `deleteEvent`.
- **`bookings`**: Concurrency-safe booking (`SELECT ... FOR UPDATE`), `BookingIdempotencyKey` deduplication/mismatch rejection, owner-only atomic cancellation, digital ticket reference lookup, single-use admin check-in, `[LOCAL_NOTIFICATION]` logs.
- **`saved-events`**: Persistent user bookmarks and transparent category-affinity recommendations.
- **`admin`**: PostgreSQL CTE analytics dashboard, bookings ledger filtering, audit log query, formula-safe CSV export.
- **`audit`**: Recursive secret/PII redactor + append-only `AuditLog` writer bound to request correlation IDs.
- **`health`**: Liveness + real `SELECT 1` PostgreSQL readiness check (`GET /api/health`).
- **`prisma`**: `pg.Pool` + `@prisma/adapter-pg` lifecycle management.

---

## Database Schema, Concurrency & Invariants

### Core Tables (`apps/api/prisma/schema.prisma` & `migration.sql`)
- **`users`**: `id` (`UUID`), `email` (`UNIQUE`), `name`, `password_hash`, `role` (`USER` | `ADMIN`), timestamps.
- **`events`**: `id` (`UUID`), `event_code` + functional unique index `UPPER(event_code)`, `name`, `description`, `venue`, `organizer`, `category` (`CONCERT` | `CONFERENCE` | `SPORTS` | `THEATRE`), `image_url`, `starts_at` (`TIMESTAMPTZ`), `ticket_price_cents` (`Int`), `currency` (`USD`), `total_seats`, `available_seats`, `status` (`PUBLISHED` | `CANCELLED`).
- **`bookings`**: `id` (`UUID`), `booking_reference` (`UNIQUE`), `user_id` (`ON DELETE RESTRICT`), `event_id` (`ON DELETE RESTRICT`), `ticket_count`, `unit_price_cents`, `total_price_cents`, `currency`, `status` (`CONFIRMED` | `CANCELLED`), `booked_at`, `cancelled_at`, `checked_in_at`, `checked_in_by`.
- **`booking_idempotency_keys`**: `id`, `user_id`, `event_id`, `key`, `request_hash` (`SHA-256`), `booking_id`, `response_status`, `response_body`, `expires_at`, `UNIQUE (user_id, key)`.
- **`saved_events`**: Composite key `(user_id, event_id)`.
- **`audit_logs`**: `actor_id`, `actor_role`, `action`, `entity_type`, `entity_id`, `request_id`, `before_state` (`Json`), `after_state` (`Json`), `created_at`.

### Concurrency & Money Protection Mechanisms
- **Pessimistic Row-Level Locking:**
  - `bookTickets` locks the target `events` row (`SELECT ... FROM events WHERE id = $1::uuid FOR UPDATE`) *before* inserting `booking_idempotency_keys`, preventing FK errors on missing events and serializing concurrent buyers on the same event.
  - `cancelBooking` locks `bookings` (`FOR UPDATE`) -> checks ownership, status, and `checked_in_at IS NULL` -> locks `events` (`FOR UPDATE`) -> checks `starts_at > now` -> atomically marks `CANCELLED` and increments `available_seats` back. Because booking creation never locks existing booking rows, `book`, `add-seats`, and `cancel` cannot form a lock-ordering deadlock cycle.
- **Database `CHECK` Constraints & Foreign Keys:** `available_seats >= 0`, `available_seats <= total_seats`, `ticket_count >= 1`, `ticket_price_cents >= 0`, `ON DELETE RESTRICT` preventing orphaned bookings if event deletion is attempted at SQL level.
- **Database-Backed Idempotency:** Expired keys (`expires_at <= now`) are purged before claim; identical keys with matching payload replay the persisted booking snapshot (`200 OK`, `X-Idempotent-Replay: true`); key reuse with a changed ticket count or event fails (`409 IDEMPOTENCY_KEY_CONFLICT`); concurrent in-flight keys return `409 IDEMPOTENCY_IN_PROGRESS`.
- **Integer Minor Units & Immutable Snapshots:** All currency math operates in integer USD cents (`packages/shared/src/money.ts`, capped by PostgreSQL `INT4` `2,147,483,647` cents). Every booking copies `unitPriceCents` and `totalPriceCents` at purchase time so admin price updates never alter historical bookings.

---

## Security Controls & Business Rules

- **Password Security & Login Timing:** Argon2id (`memoryCost: 65536`, `timeCost: 3`, `parallelism: 1`) plus constant-time dummy verification for unknown emails.
- **JWT Verification & Session Integrity:** `HS256` algorithm pinning, `issuer`/`audience`/`exp` checks, fail-fast `JWT_SECRET` enforcement, and DB lookup in `JwtStrategy.validate` so deleted users or role changes take effect immediately.
- **RBAC & BOLA Enforcement:** Server-side `@Roles('ADMIN')` + `RolesGuard` on all admin routes, strict `booking.userId === currentUser.id` ownership checks (`403 Forbidden`), and protected `DELETE` when an event has bookings (`409 EVENT_HAS_BOOKINGS`).
- **Strict Input & Exception Hygiene:** Global `ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true, enableImplicitConversion: false })` paired with custom `@StrictBodyNumber()`, `@StrictQueryNumber()`, `@StrictQueryBoolean()`, `@TrimString()`, and `@MinTrimmedLength()` decorators rejecting boolean/null coercion attacks cleanly; `GlobalExceptionFilter` handles malformed JSON (`400`), oversized payloads (`413`), and PostgreSQL constraint codes without leaking stack traces.
- **HTTP Hardening:** Helmet headers, explicit `CORS_ORIGIN` allowlist, `@nestjs/throttler` global + auth rate limits, `X-Request-Id` correlation headers, and explicit `TRUST_PROXY` opt-in (`false` by default).

---

## REST API Reference

Base URL: `/api` | Interactive OpenAPI UI (non-production): `GET /api/docs`

> **API Catalog Scope Note ([ADR-0004](docs/adr/0004-public-catalog-vs-protected-routes.md)):**  
> To support guest discovery, filtering, and event details prior to authentication without mock arrays, non-PII catalog reads (`GET /api/events`, `GET /api/events/search`, `GET /api/events/:id`, `GET /api/health`) are intentionally public. All mutations (`POST`, `PUT`, `DELETE`), bookings, cancellations, saved events, ticket lookups, and `/api/admin/*` endpoints strictly require Bearer JWT authentication plus role/ownership enforcement.

| Group | Method & Path | Access | Summary |
|---|---|---|---|
| **Health** | `GET /api/health` | Public | Liveness & live PostgreSQL `SELECT 1` readiness |
| **Auth** | `POST /api/auth/register` | Public (throttled) | Create `USER` account (`role` rejected if supplied) |
| **Auth** | `POST /api/auth/login` | Public (throttled) | Authenticate & receive signed JWT + safe user profile |
| **Auth** | `GET /api/auth/me` | Bearer JWT | Return current authenticated user profile |
| **Events** | `GET /api/events` | Public | List paginated upcoming (`PUBLISHED`, `startsAt > now`) events |
| **Events** | `GET /api/events/search` | Public | Search/filter by `q`, `name`, `venue`, `category`, `dateFrom`, `dateTo`, `minPrice`, `maxPrice`, `onlyAvailable`, `includePast`, `sortBy`, `sortOrder`, `page`, `limit` |
| **Events** | `GET /api/events/:id` | Public | Full event details + server `lifecycleState`, `isSoldOut`, `isBookable` |
| **Events** | `POST /api/events` | `ADMIN` | Create event with unique normalized `eventCode` |
| **Events** | `PUT /api/events/:id` | `ADMIN` | Update event details atomically (`FOR UPDATE`; capacity managed via `add-seats`) |
| **Events** | `DELETE /api/events/:id` | `ADMIN` | Delete event only when zero bookings exist (`409` otherwise) |
| **Events** | `POST /api/events/:id/add-seats` | `ADMIN` | Atomically add seats (`{ "seats": N }`) to upcoming `PUBLISHED` events |
| **Bookings** | `POST /api/events/:id/book` | Bearer JWT | Book whole-number tickets (`{ "tickets": N }`) with optional `Idempotency-Key` |
| **Bookings** | `GET /api/bookings/me` | Bearer JWT | List caller's bookings with price snapshots & `canCancel` eligibility |
| **Bookings** | `POST /api/bookings/:id/cancel` | Booking Owner | Atomically cancel before start time & restore inventory once |
| **Tickets** | `GET /api/bookings/reference/:reference` | Owner / `ADMIN` | Lookup digital pass backing QR verification |
| **Tickets** | `POST /api/bookings/reference/:reference/check-in` | `ADMIN` | Single-use check-in marking `checkedInAt` |
| **Saved** | `GET /api/saved-events`, `POST/DELETE /api/saved-events/:eventId` | Bearer JWT | Manage personal bookmarks |
| **Saved** | `GET /api/saved-events/recommendations` | Bearer JWT | Rule-based category affinity suggestions |
| **Admin** | `GET /api/admin/analytics` | `ADMIN` | Real PostgreSQL revenue, capacity & status distribution |
| **Admin** | `GET /api/admin/events`, `GET /api/admin/bookings` | `ADMIN` | Full platform event & filterable booking tables |
| **Admin** | `GET /api/admin/audit-logs`, `GET /api/admin/export/bookings.csv` | `ADMIN` | Filterable audit trail & formula-safe CSV download |

---

## Frontend Routes & User Journeys

| Route | Access | Purpose |
|---|---|---|
| `/` | Public | Editorial hero showcase, category quick links, featured upcoming events |
| `/events` | Public | Multi-filter live event search (`q`, `venue`, `category`, date/price ranges, availability, past toggle, sorting, URL sync) |
| `/events/:id` | Public | Detailed event page, bookmark action, availability status, and multi-step `BookingModal` |
| `/login`, `/register` | Public | Validated auth forms preserving intended redirect destination & selected ticket count |
| `/bookings` | Authenticated | Customer bookings ledger, historical prices, status filter, atomic cancellation dialog |
| `/tickets/:reference` | Authenticated | Digital Ticket Pass with QR code & verification reference (+ single-use Admin check-in) |
| `/saved` | Authenticated | Bookmarked events + category-affinity recommendations |
| `/profile` | Authenticated | Authenticated user profile & role overview |
| `/admin`, `/admin/events`, `/admin/bookings`, `/admin/audit` | `ADMIN` only | Analytics charts, Event CRUD & `+ Seats` modal, filtered Bookings + CSV export, Audit timeline |

---

## Prerequisites & Local Setup (No Docker Required on Windows)

### Requirements
- **Node.js `>= 24.x`** (verified on `v24.15.0` & npm `11.12.1`)
- Either **Docker Desktop / Compose** OR local PostgreSQL (included automatically for Windows development/testing via `embedded-postgres` in `scripts/pg-helper.mjs`)

### Local Host Setup (PowerShell)

1. **Install dependencies and create `.env`:**
   ```powershell
   npm install
   Copy-Item .env.example .env
   ```
   *(On Bash/macOS/Linux: `cp .env.example .env`.)*
2. **Build shared workspace, generate Prisma Client, and compile apps:**
   ```powershell
   npm run build --workspace=@seatharbor/shared
   npm run prisma:generate
   npm run build
   ```
3. **Initialize, migrate, and seed real local PostgreSQL (`17.12`):**
   ```powershell
   node scripts/setup-local-db.mjs
   ```
4. **Start PostgreSQL + API + Frontend (3 terminals):**
   - **Terminal 1 (PostgreSQL on port `5432`):**
     ```powershell
     npm run db:local
     ```
   - **Terminal 2 (NestJS API on `http://localhost:3000/api`, Swagger at `http://localhost:3000/api/docs`):**
     ```powershell
     npm run dev:api
     ```
   - **Terminal 3 (Vite React SPA on `http://localhost:5173`):**
     ```powershell
     npm run dev:web
     ```

### Seeded Demo Credentials (Development Database Only)
- **Administrator:** `admin@seatharbor.dev` / `AdminDemo#2026!`
- **Customer:** `alex@seatharbor.dev` / `CustomerDemo#2026!` *(plus secondary demo account `priya@seatharbor.dev` / `CustomerDemo#2026!`)*

---

## Docker Compose Setup

For Linux, macOS, or Windows hosts with Docker Desktop installed ([docker-compose.yml](docker-compose.yml) runs `postgres:17-alpine`, compiled `apps/api`, and Nginx `apps/web`):

1. Export a strong `JWT_SECRET` (at least 32 characters — API startup fails fast if omitted):
   ```powershell
   $env:JWT_SECRET = "replace-with-a-32-character-minimum-random-secret"
   docker compose up --build
   ```
2. Optional development seed inside the running API container (only run on non-production demo databases — runs compiled JS using production dependencies only):
   ```powershell
   docker compose exec api sh -c "ALLOW_PROD_SEED=true node apps/api/dist/seed.js"
   ```
3. Access Web UI (`http://localhost:5173` with Nginx `/api/` reverse proxy) and local API Health (`http://localhost:3000/api/health`).

---

## Deploying on Render (+ Free Neon PostgreSQL)

Full free-tier trade-offs are documented in [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md). If deploying directly from GitHub onto **Render**:

1. **PostgreSQL Database (Neon Recommended):** Render's free PostgreSQL tier **expires after 30 days**. Create a free PostgreSQL database on [Neon](https://neon.tech) *(or use Render DB only for temporary demos)* and copy its `DATABASE_URL`.
2. **Backend Web Service (`apps/api`):**
   - **Runtime:** Docker (`apps/api/Dockerfile`, build context `.`)
   - **Docker Command:** Leave **blank** — `apps/api/Dockerfile` boots `node apps/api/dist/start.js`, which runs `prisma migrate deploy` natively before starting NestJS (no fragile shell command override needed, compatible with Render Free Tier where pre-deploy commands and interactive shells are disabled).
   - **Health Check Path:** `/api/health`
   - **Env Vars:** `NODE_ENV=production`, `DATABASE_URL=<postgres url>`, `JWT_SECRET=<32+ char secret>`, `JWT_ISSUER=seatharbor-api`, `JWT_AUDIENCE=seatharbor-web`, `CORS_ORIGIN=https://<your-web>.onrender.com`, `TRUST_PROXY=true`, `ENABLE_SWAGGER=false`. *(Do not override `PORT` — Render injects `PORT` dynamically.)*
   - *(Optional one-time demo seed on an empty Neon DB from your local terminal)*: run `$env:DATABASE_URL="<your-neon-url>"; npm run db:seed` cleanly once in PowerShell.
3. **Frontend Static Site (`apps/web`):**
   - **Build Command:** `npm ci && npm run build --workspace=@seatharbor/shared && npm run build --workspace=@seatharbor/web`
   - **Publish Directory:** `apps/web/dist`
   - **Env Var:** `VITE_API_URL=https://<your-api>.onrender.com/api`
   - **Redirects / Rewrites:** Add `/*` -> `/index.html` (`Rewrite`) so deep React Router links work cleanly on page reload.

---

## Environment Variables

| Variable | Purpose | Default / Example |
|---|---|---|
| `DATABASE_URL` | PostgreSQL connection string | `postgresql://seatharbor:seatharbor_dev_password@localhost:5432/seatharbor?schema=public` |
| `TEST_DATABASE_URL` | Optional external test PostgreSQL DB | `postgresql://seatharbor:seatharbor_dev_password@localhost:5433/seatharbor_test?schema=public` |
| `PORT` | NestJS API HTTP port | `3000` |
| `JWT_SECRET` | HS256 signing key (`>= 32` chars, required) | *(none in prod; fail-fast)* |
| `JWT_ISSUER` / `JWT_AUDIENCE` / `JWT_EXPIRES_IN` | JWT claim pinning & TTL | `seatharbor-api` / `seatharbor-web` / `1h` |
| `CORS_ORIGIN` | Allowed frontend origin(s) | `http://localhost:5173` |
| `TRUST_PROXY` | Enable Express `trust proxy` only behind a trusted reverse proxy | `false` (`true` behind Nginx/Render proxy without exposed port `3000`) |
| `THROTTLE_TTL_MS` / `THROTTLE_LIMIT` | Global API rate limits | `60000` / `120` |
| `AUTH_THROTTLE_LIMIT` | Auth endpoint rate limit (`POST /auth/login`, `/register`) | `15` per 60s |
| `ENABLE_SWAGGER` | Expose `/api/docs` when `NODE_ENV !== 'production'` | `true` (dev) / `false` (prod) |
| `VITE_API_URL` | Frontend API base URL | `/api` (proxied in Vite & Nginx) |

---

## Automated Verification & Concurrency Proofs

All automated checks run end-to-end against real PostgreSQL `17.12` and Chromium (`50/50` tests passing, `0` failed, `0` skipped — see [reports/TEST_REPORT.md](reports/TEST_REPORT.md)):

| Suite | Command | Latest Observed Result |
|---|---|---|
| Format Check | `npm run format:check` | **PASS** (Prettier verified) |
| Typecheck | `npm run typecheck` | **PASS** (`shared`, `api`, `web` strict TS) |
| Lint | `npm run lint` | **PASS** (`0` errors, `0` warnings incl. React Compiler hooks & `jsx-a11y`) |
| Unit Tests | `npm run test:unit` | **36/36 PASS** (`@seatharbor/shared`: `8/8`, `@seatharbor/api`: `24/24`, `@seatharbor/web`: `4/4`) |
| Real-PG Integration | `npm run test:integration` | **6/6 PASS** across 2 files, verified `3/3` consecutive runs (`54.11s`, `46.83s`, `48.90s`) |
| Real-PG Concurrency | `npm run test:concurrency` | **6/6 PASS** (covering `10` contention races) |
| Full Build | `npm run build` | **PASS** (`shared`, `api` + `dist/start.js` + `dist/seed.js`, Vite `2423` modules in `659ms`) |
| Playwright E2E + `axe-core` | `npm run test:e2e` | **2/2 PASS** (`17.4s` incl. shared-DB post-concurrency reset, `0` critical/serious accessibility violations, `9` screenshots) |

```powershell
# PowerShell: cache SWC native bindings locally inside restricted environments
$env:SWC_NATIVE_BINDING_CACHE = "$PWD\.swc-cache"

npm run build --workspace=@seatharbor/shared
npm run prisma:generate
npm run format:check
npm run typecheck
npm run lint
npm run test:unit
npm run test:integration
npm run test:concurrency
npm run build
npm run test:e2e
```

### Highlight Concurrency Measurement (`booking-concurrency.spec.ts`)
- **Scenario 1 (`100` simultaneous booking requests across 25 users for `1` remaining seat):**  
  Measured output: `[CONCURRENCY_100_VS_1] total=100 succeeded=1 rejected=99 finalAvailableSeats=0 confirmedBookings=1` (`5316ms`, zero oversells, zero negative inventory).

---

## Documentation & Evidence Index

- **Requirement Traceability:** [Assessment Traceability Matrix](docs/ASSESSMENT_REQUIREMENTS.md)
- **Architecture & Decisions:** [System Architecture](docs/ARCHITECTURE.md) · [Domain Model](docs/DOMAIN_MODEL.md) · [Engineering Decisions](docs/ENGINEERING_DECISIONS.md) · [ADRs (`0001`–`0006`)](docs/adr/)
- **API, Security & Deployment:** [API Contract](docs/API_CONTRACT.md) · [Security Threat Model](docs/SECURITY_THREAT_MODEL.md) · [Deployment Guide](docs/DEPLOYMENT.md)
- **Verification & Audits:** [Test Report](reports/TEST_REPORT.md) · [Evidence Index](reports/ENGINEERING_EVIDENCE_INDEX.md) · [Independent AI Audit (Part B)](reports/INDEPENDENT_AI_AUDIT.md) · [Final AI Evaluation (Part E)](reports/FINAL_AI_EVALUATION.md) · [AI Scorecard](reports/AI_EVALUATION_SCORECARD.md)
- **Delivery & Interviews:** [Final Verification Matrix](docs/FINAL_VERIFICATION.md) · [AI Evaluation Guide](docs/AI_EVALUATION_GUIDE.md) · [Interview Preparation](docs/INTERVIEW_PREPARATION.md) · [Prompts Export Policy](prompts/README.md)

---

## Known Limitations & Operational Disclosure

1. **Git Initialization & Honest Commit History Disclosure:** The Incubyte assessment was received on **10 December 2026, 7:53 PM** (submission deadline **13 December 2026, 10:00 PM IST**). Git was initialized on **12 December 2026** (using real system timestamps; never backdated) *after* most of the implementation was completed and verified. Rather than fabricating an artificial Red-Green-Refactor Git timeline, commits are organized into honest logical groups (workspace/tooling, shared contracts, Prisma/PostgreSQL schema, backend modules, frontend SPA, automated tests, deployment, docs/reports/prompts) — while the underlying TDD development and audit trail are preserved verbatim in [`prompts/`](prompts/) and [`reports/`](reports/).
2. **Container Runtime on Host:** `docker` and system `psql` are absent on the local Windows workstation; Compose manifests are validated statically while runtime database tests run via genuine `postgres.exe` binaries (`embedded-postgres`).
3. **No Fabricated Live Hosting or SMTP:** Email notifications emit structured local server logs (`[LOCAL_NOTIFICATION]`) without external SMTP secrets, and no paid/credit-card cloud hosting URL is claimed (`docs/DEPLOYMENT.md`).
4. **Statement Coverage Percentage & Offline Audit:** `@vitest/coverage-v8` is not installed (no fabricated `%` coverage claims), and `npm audit` could not reach `registry.npmjs.org` inside the offline network sandbox.
5. **Complete AI Conversation Archive:** All raw unedited session logs — primary orchestrator (`prompts/session-f81c0153.jsonl`) and all three isolated specialist subagents — are preserved directly in [`prompts/`](prompts/).

---

## My AI Usage

### Which AI Tools Were Used
- **Google Antigravity IDE / Coding Agent** (`gemini-4-hydrogen-xhigh` / Antigravity subagent workflows) for interactive architectural design, Red-Green-Refactor code authoring, Playwright/Chromium E2E verification, multi-agent independent auditing, and documentation synthesis.

### How They Were Used
- **Phase 0 & Phase 1 (Research & Architecture):** Extracted requirements cleanly from `project details.pdf`, mapped the traceability matrix (`docs/ASSESSMENT_REQUIREMENTS.md`), drafted ADRs (`0001`–`0006`), Prisma relational constraints, and the OWASP API Security threat model before writing application code.
- **Phase 2–6 (Backend & Frontend Implementation):** Scaffolded the monorepo, shared minor-unit monetary math, NestJS modules with pessimistic PostgreSQL locking (`SELECT ... FOR UPDATE`), React 19 editorial UI, and Admin Operations console.
- **Phase 7–9 (Adversarial Independent Auditing & Remediation):** Launched separate specialist subagent reviewers (`Frontend & Architecture Auditor`, `Security & Concurrency Auditor`, and a fresh Part E evaluator) to attack the finished codebase blindly across OWASP API risks, transaction boundaries, accessibility, and edge cases.

### Tasks Assisted
- Initial documentation blueprints (`RESEARCH.md`, `ARCHITECTURE.md`, `API_CONTRACT.md`, `DOMAIN_MODEL.md`).
- Prisma schema + raw SQL migration `CHECK` & functional unique indexes (`migration.sql`).
- Concurrency stress test harness (`apps/api/test/concurrency/booking-concurrency.spec.ts`) and embedded PostgreSQL test automation (`scripts/pg-helper.mjs`).
- React UI pages, Tailwind styling, bespoke category vector illustrations (`apps/web/public/images/events/*.svg`), and Playwright + `axe-core` E2E suite.

### How Generated Work Was Verified
- Every generated module was verified against real toolchain execution rather than assumed correct: TypeScript (`npm run typecheck`), ESLint incl. React Compiler hooks rules (`npm run lint`), Prettier (`npm run format:check`), unit tests (`36/36`), real PostgreSQL integration tests (`6/6` across 2 files verified `3/3` back-to-back), real PostgreSQL concurrency tests (`6/6`), Vite production builds (`dist/start.js`, `dist/seed.js`, Web bundle), live headless Chromium E2E runs (`2/2`), `axe-core` accessibility scans, and visual inspection of all 9 desktop/mobile PNG screenshots.

### What Was Manually Reviewed or Modified (And Remediated via Independent Audits)
Independent auditing exposed concrete defects in initial drafts that were explicitly fixed and regression-tested:
- Fixed `Dialog` focus-trap re-execution (`CRIT-01`) caused by `[open, onClose]` dependencies stealing focus on every form keystroke.
- Reordered `BookingsService.bookTickets` so event row locks occur prior to `BookingIdempotencyKey` inserts (`BE-01`), added expired idempotency key cleanup (`BE-02`), guarded null `responseBody` fallback (`BE-03`), wrapped `updateEvent`/`deleteEvent` in locked transactions (`BE-04`/`BE-15`), replaced `@Type(() => Number)` coercion with `@StrictBodyNumber()` (`BE-07`), and bounded INT4 ticket totals cleanly (`BE-05`).
- Fixed `EventsPage` React Router checkbox sync (`HIGH-01`), local calendar-day date bounds (`HIGH-05`), unified debounced input batching, `AuthProvider` React Query cache purging (`HIGH-02`), unified Zod schemas across Admin Create/Edit forms (`HIGH-03`), seed capacity vs confirmed booking reconciliation (`MED-08`), and `.github/workflows/ci.yml` + `apps/api/Dockerfile` + Nginx reverse proxy (`CRIT-02`, `CRIT-03`, `HIGH-04`).
- Following the Part E independent evaluation simulation (`reports/FINAL_AI_EVALUATION.md`), split rate-limit integration into `auth-throttle.integration.spec.ts` to eliminate intermittent Windows Vitest teardown aborts, compiled `apps/api/src/seed.ts` into `dist/seed.js` for zero-devDep Docker seeding, hardened Nginx `location ^~ /api/` + headers, gated Express `TRUST_PROXY`, and reconciled all doc/evidence links.

### Git History & Honest Process Note
- Git was initialized on **12 December 2026** (after receipt on **10 December 2026, 7:53 PM**, prior to the **13 December 2026, 10:00 PM IST** submission deadline) once most of the initial implementation was already built. Rather than fabricating synthetic Red-Green-Refactor Git timestamps, commits follow honest logical feature/module boundaries (`chore`, `shared`, `prisma`, `feat(api)`, `feat(web)`, `test`, `docs`) with `Co-authored-by: Google Antigravity <noreply@antigravity.google>` trailers (using an unlinked domain email instead of `AI@users.noreply.github.com` so GitHub does not erroneously link the unrelated `@ai` account as a contributor), while the actual iterative design, test-first specs, and independent audit cycles are preserved verbatim inside [`prompts/`](prompts/) and [`reports/`](reports/).

### Reflection on AI Impact
- AI dramatically accelerated scaffolding boilerplate (NestJS modules, OpenAPI decorators, Tailwind components, repetitive test fixtures) and enabled rapid parallel adversarial review across frontend accessibility, backend security, and database isolation.
