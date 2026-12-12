# Assessment Requirements Traceability Matrix

Source document: [project details.pdf](file:///C:/Users/Piyush%20Gupta/Desktop/incubyte%20project/project%20details.pdf) (Pages 1–4), extended by Master Execution Instructions.

Status legend:
- `Pending` — Not yet implemented/verified
- `In Progress` — Design or partial implementation underway
- `Implemented (Unverified)` — Code exists, verification pending
- `Verified` — Implemented and directly verified by automated tests / execution
- `Blocked` — Blocked by an explicit external constraint (documented below)

> **Design Note (`ADR-0004`):** `project details.pdf` groups `GET /api/events` and `GET /api/events/search` under `Events (Protected)`, whereas Master Execution Instructions Part 5.1 require guest access to Landing, Event Discovery, Search Results, and Event Details before signing in. Following [ADR-0004](file:///C:/Users/Piyush%20Gupta/Desktop/incubyte%20project/docs/adr/0004-public-catalog-vs-protected-routes.md), read-only catalog endpoints expose strictly public event attributes, while every write operation, booking, cancellation, saved-event action, digital ticket lookup, and `/admin/*` endpoint enforces strict JWT + RBAC/ownership authorization.

---

## 1. Technology Stack & Database

| ID | Original Requirement | Source | Implementation Location | Relevant Test Cases | Verification Method | Status |
|---|---|---|---|---|---|---|
| REQ-TECH-01 | Backend RESTful API using Node.js & TypeScript (NestJS chosen) | PDF p.1 / Master Part 1 | `apps/api/src/` | Unit (`20`), Integration (`5`), Concurrency (`6`), E2E (`2`) | `npm run build`, `test:unit`, `test:integration`, `test:e2e` | Verified |
| REQ-TECH-02 | Persistent database (PostgreSQL chosen); never use an in-memory database as actual data store | PDF p.1 / Master Part 1 | `apps/api/prisma/schema.prisma`, `apps/api/prisma/migrations/`, `scripts/pg-helper.mjs` | PostgreSQL 17.12 integration (`5/5`) & concurrency (`6/6`) suites + SQL constraints | `prisma migrate deploy` + real PG test runs | Verified |
| REQ-TECH-03 | Frontend SPA using React, HTML5, CSS3, Tailwind CSS | PDF p.2 / Master Part 1 | `apps/web/src/` | Component unit (`4/4`), Playwright E2E + `axe-core` (`2/2`) | Vite build + browser QA (`screenshots/01..09`) | Verified |

## 2. Authentication & Security

| ID | Original Requirement | Source | Implementation Location | Relevant Test Cases | Verification Method | Status |
|---|---|---|---|---|---|---|
| REQ-AUTH-01 | `POST /api/auth/register` allows users to register | PDF p.1 | `apps/api/src/modules/auth/auth.controller.ts`, `auth.service.ts`, `dto/auth.dto.ts` | Registration validation, trimming, duplicate `EMAIL_ALREADY_EXISTS`, Argon2id hashing | `auth.service.spec.ts`, `api.integration.spec.ts`, `e2e/seatharbor.spec.ts` | Verified |
| REQ-AUTH-02 | `POST /api/auth/login` allows users to log in and receive token | PDF p.1 | `apps/api/src/modules/auth/auth.controller.ts`, `auth.service.ts` | Valid login, invalid credentials, timing-safe Argon2 verify, rate limit (`429`) | `auth.service.spec.ts`, `api.integration.spec.ts`, `e2e/seatharbor.spec.ts` | Verified |
| REQ-AUTH-03 | Token-based authentication (JWT) secures protected endpoints | PDF p.1 | `apps/api/src/modules/auth/strategies/jwt.strategy.ts`, `guards/jwt-auth.guard.ts` | Missing/invalid JWT rejected (`401`); HS256/iss/aud/exp pinned | `api.integration.spec.ts` | Verified |
| REQ-AUTH-04 | Role-based authorization separates Admin and Customer capabilities | PDF p.1–2 / Master Part 4.6 | `apps/api/src/common/guards/roles.guard.ts`, `@Roles('ADMIN')` | Non-admin calling admin endpoints (`403`), customer redirected from `/admin` | `api.integration.spec.ts`, `e2e/seatharbor.spec.ts` | Verified |

## 3. Event Endpoints & Model

| ID | Original Requirement | Source | Implementation Location | Relevant Test Cases | Verification Method | Status |
|---|---|---|---|---|---|---|
| REQ-EVT-01 | Event entity has unique ID, unique event code, name, venue, category (`concerts`, `conferences`, `sports`, `theatre`), date/time, ticket price, available seats | PDF p.1 | `apps/api/prisma/schema.prisma`, `packages/shared/src/domain.ts`, `apps/api/src/modules/events/` | Category normalization, money minor-unit conversion, DB constraints | `shared.spec.ts`, `events.service.spec.ts`, `api.integration.spec.ts` | Verified |
| REQ-EVT-02 | `POST /api/events` creates a new event (Admin only) | PDF p.1 | `apps/api/src/modules/events/events.controller.ts`, `events.service.ts` | Admin create succeeds (`201`); customer (`403`); duplicate code (`409`); concurrent create | `events.service.spec.ts`, `api.integration.spec.ts`, `booking-concurrency.spec.ts`, `e2e/seatharbor.spec.ts` | Verified |
| REQ-EVT-03 | `GET /api/events` lists upcoming events | PDF p.1 | `apps/api/src/modules/events/events.controller.ts`, `events.service.ts` | Excludes past and cancelled events; pagination & sorting (public per `ADR-0004`) | `api.integration.spec.ts`, `e2e/seatharbor.spec.ts` | Verified |
| REQ-EVT-04 | `GET /api/events/search` filters by name, venue, category, date range, price range | PDF p.1 | `apps/api/src/modules/events/events.service.ts`, `dto/events.dto.ts` | Individual & combined filters, case-insensitivity, date-only end-of-day bounds, invalid query rejection | `audit-and-search.spec.ts`, `api.integration.spec.ts`, `e2e/seatharbor.spec.ts` | Verified |
| REQ-EVT-05 | `PUT /api/events/:id` updates event details (Admin only) | PDF p.1 | `apps/api/src/modules/events/events.controller.ts`, `events.service.ts` | Row-locked transactional update, duplicate code rejected (`409`), concurrent `PUT` race, non-admin (`403`) | `events.service.spec.ts`, `api.integration.spec.ts`, `booking-concurrency.spec.ts`, `e2e/seatharbor.spec.ts` | Verified |
| REQ-EVT-06 | `DELETE /api/events/:id` deletes an event (Admin only) | PDF p.1 | `apps/api/src/modules/events/events.controller.ts`, `events.service.ts` | Unbooked delete succeeds; booked event rejected (`409 EVENT_HAS_BOOKINGS`); concurrent `DELETE` vs `book` race | `events.service.spec.ts`, `api.integration.spec.ts`, `booking-concurrency.spec.ts`, `e2e/seatharbor.spec.ts` | Verified |

## 4. Bookings, Inventory & Business Rules

| ID | Original Requirement | Source | Implementation Location | Relevant Test Cases | Verification Method | Status |
|---|---|---|---|---|---|---|
| REQ-BIZ-01 | Unique event code: no two events share an event code; duplicate add/update rejected with clear error | PDF p.2 | `events.event_code` + `events_event_code_upper_key` + `EventsService` | Duplicate create/update + 10-way concurrent create & 5-way concurrent update | `events.service.spec.ts`, `api.integration.spec.ts`, `booking-concurrency.spec.ts` | Verified |
| REQ-BIZ-02 | Ticket count: whole integer `>= 1` and `<= availableSeats`; invalid requests fail without mutating inventory | PDF p.2 | `BookTicketsDto`, `StrictBodyNumber`, `BookingsService`, PG `CHECK` constraints | `0`, `-2`, `1.5`, `true`, `null`, `> availableSeats` (`409`), capacity > 100 (`120` -> `201`), INT4 guard | `bookings.service.spec.ts`, `api.integration.spec.ts` | Verified |
| REQ-BIZ-03 | No past events: event whose date/time has passed cannot be booked (server-side UTC time) | PDF p.2 | `BookingsService.bookTickets` + `ClockService` | Booking past event (`startsAt <= now`) rejected `409 EVENT_ALREADY_STARTED` | `bookings.service.spec.ts`, `api.integration.spec.ts` | Verified |
| REQ-BIZ-04 | `POST /api/events/:id/book` accepts `{ "tickets": N }` and atomically decreases available seats | PDF p.1–2 | `BookingsService.bookTickets` (`SELECT ... FOR UPDATE`) | Single booking, 100-vs-1 concurrency (`1 succeeded / 99 rejected`), idempotency keys & expiry | `bookings.service.spec.ts`, `idempotency.spec.ts`, `booking-concurrency.spec.ts` | Verified |
| REQ-BIZ-05 | Booking record persists user, event, ticket count, total price, snapshot unit price at booking time, timestamp, status (`confirmed`/`cancelled`) | PDF p.2 | `Booking` model in `schema.prisma`, `BookingsService`, `bookings.mapper.ts` | Verify persisted fields, price snapshot immutability, status filter | `bookings.service.spec.ts`, `api.integration.spec.ts` | Verified |
| REQ-BIZ-06 | `POST /api/events/:id/add-seats` accepts `{ "seats": N }` (Admin only) and increases available seats | PDF p.1 | `EventsController.addSeats`, `EventsService.addSeats` (`FOR UPDATE`) | Positive int check, non-admin (`403`), cancelled guard (`409`), concurrent book + add-seats (`totalSeats - availableSeats === confirmedSum`) | `events.service.spec.ts`, `api.integration.spec.ts`, `booking-concurrency.spec.ts`, `e2e/seatharbor.spec.ts` | Verified |
| REQ-BIZ-07 | `GET /api/bookings/me` lists authenticated user's bookings | PDF p.1 | `BookingsController.myBookings`, `BookingsService.getMyBookings` | Returns only caller's paginated bookings with snapshot pricing & cancellation eligibility | `api.integration.spec.ts`, `e2e/seatharbor.spec.ts` | Verified |
| REQ-BIZ-08 | `POST /api/bookings/:id/cancel`: only owner, only before event starts, atomic status change + inventory restoration, cannot cancel twice | PDF p.1–2 | `BookingsService.cancelBooking` (`bookings` & `events` `FOR UPDATE`) | Owner vs BOLA non-owner (`403`), before vs after start (`409`), checked-in block (`409`), double-cancel, 10-way concurrent cancel | `bookings.service.spec.ts`, `api.integration.spec.ts`, `booking-concurrency.spec.ts`, `e2e/seatharbor.spec.ts` | Verified |
| REQ-BIZ-09 | Price integrity: updating event ticket price never alters existing booking's unit or total price | Master Part 1/4.3 | `Booking.unitPriceCents`, `Booking.totalPriceCents` (`packages/shared/src/money.ts`) | Admin raises ticket price after booking; customer booking preserves original snapshot | `bookings.service.spec.ts`, `api.integration.spec.ts` | Verified |

## 5. Frontend SPA Requirements

| ID | Original Requirement | Source | Implementation Location | Relevant Test Cases | Verification Method | Status |
|---|---|---|---|---|---|---|
| REQ-FE-01 | User registration and login forms | PDF p.2 | `apps/web/src/pages/RegisterPage.tsx`, `LoginPage.tsx` | Form validation, invalid password alert, registration & sign-in, guest redirect `from` | `e2e/seatharbor.spec.ts` | Verified |
| REQ-FE-02 | Upcoming events dashboard / landing discovery page | PDF p.2 | `apps/web/src/pages/LandingPage.tsx` | Real API event grid, category cards, personalized recommendations, error/loading states | `e2e/seatharbor.spec.ts`, `screenshots/01..02` | Verified |
| REQ-FE-03 | Search and filter UI (name, venue, category, date range, price range) | PDF p.2 | `apps/web/src/pages/EventsPage.tsx` | Live API filtering, debounced inputs, price range validation, checkbox URL sync, clear filters | `e2e/seatharbor.spec.ts`, `screenshots/03` | Verified |
| REQ-FE-04 | Event details & "Book" control with ticket selector; disabled when sold out or started | PDF p.2 | `apps/web/src/pages/EventDetailPage.tsx`, `components/events/BookingModal.tsx`, `EventCard.tsx` | Sold-out & past buttons disabled; inline qty validation; `Back` flow; network-fail idempotent retry | `components.spec.tsx`, `e2e/seatharbor.spec.ts`, `screenshots/04` | Verified |
| REQ-FE-05 | "My Bookings" page listing user bookings with "Cancel" button only when eligible | PDF p.2 | `apps/web/src/pages/MyBookingsPage.tsx`, `TicketDetailPage.tsx`, `DigitalTicketPass.tsx` | Cancel eligible booking, verify seat restore, status filtering, QR ticket pass | `components.spec.tsx`, `e2e/seatharbor.spec.ts`, `screenshots/05..06` | Verified |
| REQ-FE-06 | Admin UI for event create, edit, delete, and add seats | PDF p.2 | `apps/web/src/pages/admin/{AdminOverview,AdminEvents,AdminBookings,AdminAudit}Page.tsx` | Full Admin CRUD + Zod forms + real typing focus check + add seats + filtered ledger + CSV download + audit timeline | `e2e/seatharbor.spec.ts`, `screenshots/07..09` | Verified |
| REQ-FE-07 | Responsive, accessible, visually refined UI | PDF p.2 / Master Part 6 | `apps/web/src/styles/index.css`, `components/` | Desktop (`1440px`), tablet (`768px`), mobile (`375px`) zero horizontal overflow + `axe-core` WCAG scan | `e2e/seatharbor.spec.ts` + visual screenshot review | Verified |

## 6. Process, Git, AI Transparency & Submission Deliverables

| ID | Original Requirement | Source | Implementation Location | Relevant Test Cases | Verification Method | Status |
|---|---|---|---|---|---|---|
| REQ-PROC-01 | Genuine Red-Green-Refactor TDD with high meaningful coverage | PDF p.2 | `packages/shared/test/`, `apps/api/test/`, `apps/web/test/`, `e2e/` | `32` unit, `5` integration, `6` concurrency, `2` E2E tests | Full suite execution (`0` failures, `0` skipped) | Verified |
| REQ-PROC-02 | Clean code (SOLID, modularity, clear naming, comments where helpful) | PDF p.2 | Monorepo codebase (`eslint.config.mjs`, `.prettierrc`, modular services) | `lint`, `format:check`, `typecheck`, Independent AI Audit + Part E Simulation | Static analysis + audit remediation | Verified |
| REQ-PROC-03 | Fresh Git repo with first commit dated **after** receipt date (`10 Dec 2026`), descriptive logical commits, AI co-author trailers (`Co-authored-by: ...` after 2 blank lines) | PDF p.3–4 / `GEMINI.md` | Fresh `.git` on `main` (`2026-12-12`) with logical commits + `Co-authored-by: Google Antigravity <noreply@antigravity.google>` | Real system timestamps (`>= 10 Dec 2026` receipt; plain disclosure in `README.md`) | Verified (Ready for User `git push`) |
| REQ-SUB-01 | Comprehensive `README.md` with setup, run instructions, screenshots, and mandatory `"My AI Usage"` section | PDF p.3 | `README.md` | Verified setup steps, embedded screenshots, API/route docs, and full `My AI Usage` disclosure | Direct file inspection | Verified |
| REQ-SUB-02 | Test report showing results of test suites | PDF p.3 | `reports/TEST_REPORT.md` | Exact suite counts (`46/46`), timings, and concurrency numbers from live runs | Command logs verified | Verified |
| REQ-SUB-03 | Raw unmodified AI conversation history in root `prompts/` folder | PDF p.3–4 | `prompts/` | Main session (`session-f81c0153.jsonl`) + all 3 isolated subagent `.jsonl` files preserved verbatim | File & secret-scan verification | Verified |
| REQ-SUB-04 | Optional live deployment URL (only if genuine free hosting verified & permitted) | PDF p.4 / Master Part 14 | `docs/DEPLOYMENT.md`, `docker-compose.yml` | Local multi-stage Docker Compose + Windows local PostgreSQL scripts verified; no credit-card cloud host claimed | Honest disclosure (`docs/DEPLOYMENT.md`) | Verified (Local Only; No Cloud Claimed) |
