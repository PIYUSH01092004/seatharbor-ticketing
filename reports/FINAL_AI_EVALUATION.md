# Independent Technical & Security Evaluation — SeatHarbor (Part E Simulation)

- **Evaluator Role:** Independent Senior Software Architect & Security Reviewer (Part E Simulation)
- **Evaluator Conversation ID:** `feab7866-dec5-4f2a-8c10-7b94a6293fbe`
- **Evaluation Date (System Clock):** `2026-12-12 20:22–20:27 IST` (`2026-12-12T14:50–14:57Z`)
- **Assessment Receipt Date Gate (`project details.pdf` / `GEMINI.md`):** `2026-12-14` (14 December 2026)
- **Target Repository:** `c:\Users\Piyush Gupta\Desktop\incubyte project`
- **Verification Scope:** Read-only code/schema/migration/config/frontend/screenshot/docs inspection plus live execution of `prisma:generate`, `format:check`, `typecheck`, `lint`, `build`, `test:unit`, `test:integration`, `test:concurrency`, and `test:e2e`. Zero repository files were intentionally edited by this evaluator (note: running `npm run test:e2e` regenerated `screenshots/01..09*.png` and `playwright-report/` as part of its configured script behavior).

---

## 1. Overall Assessment & Readiness Verdict

**Verdict: Conditionally Ready for Engineering Sign-Off — Blocked on External Git Date Gate (`2026-12-14`) and Requires Remediation of One Intermittent Windows Test-Worker Crash + Documentation/Docker Seed Drift.**

SeatHarbor demonstrates genuinely strong core backend, database, concurrency, and frontend engineering. Unlike superficial kata submissions, its concurrency and business invariants are backed by real PostgreSQL `17.12` row-level locking (`SELECT ... FOR UPDATE`), storage-layer `CHECK` constraints, `ON DELETE RESTRICT` foreign keys, functional case-insensitive `UPPER(event_code)` indexing, database-backed idempotency keys, integer minor-unit (`Int` cents) financial snapshots, Argon2id password hashing with timing-safe dummy verification, strict custom DTO transforms (`StrictBodyNumber`), and a working React 19 + Tailwind v4 SPA verified in Chromium.

However, strict independent inspection and fresh execution surfaced real defects and gaps that prior internal audits missed or marked resolved prematurely:

1. **High — Intermittent Integration Worker Crash on Windows (`3221226505` / `0xC0000409`):** Run 1 of `npm run test:integration` aborted abnormally after 4/5 tests passed (`Worker exited unexpectedly with exit code 3221226505`), while Run 2 passed (`5/5`). A release-blocking CI/local check cannot rely on retry luck.
2. **Medium — Documented Docker Production Seed Command Broken Under Production Image:** `README.md` instructs operators to seed via `docker compose exec api sh -c "ALLOW_PROD_SEED=true npx tsx apps/api/prisma/seed.ts"`, but `apps/api/Dockerfile` runs `npm ci --omit=dev` (stripping `tsx`, which is a `devDependency`) and omits `apps/api/src` (imported by `seed.ts`).
3. **Medium — Architectural Alignment Deviation (`GET /api/events*` Public vs. Protected Heading in PDF):** `project details.pdf` (p. 1) groups `GET /api/events` and `GET /api/events/search` under `Events (Protected)`, whereas `EventsController` serves them publicly (justified via `ADR-0004` to support guest discovery without mock data).
4. **Medium — Nginx Static Regex Shadowing & Dropped Security Headers + API `trust proxy` Exposure:** `apps/web/nginx.conf` regex asset rule overrides `/api/` prefix matching and drops `X-Frame-Options`/`Referrer-Policy` headers on static files, while `apps/api/src/bootstrap.ts` enables `trust proxy = 1` despite `docker-compose.yml` exposing port `3000` directly.
5. **Medium/Low — Stale Audit/Doc Claims & Minor Code Edge Cases:** Stray `debug.log` remains in root despite `INDEPENDENT_AI_AUDIT.md` marking `LOW-02` resolved; `reports/ENGINEERING_EVIDENCE_INDEX.md` links three non-existent doc filenames; `docs/ARCHITECTURE.md` / `ADR-0001` list non-existent `inventory`/`tickets` modules; `prompts/README.md` records a wrong UUID suffix for the Frontend Auditor; `EventsPage.tsx` debounce timer can outlive intra-route navigation; and `AdminService.getAnalytics()` filters `CONFIRMED` bookings by `event.status = 'PUBLISHED'` while leaving `CANCELLED` aggregations unfiltered.
6. **External Gates (`Blocked`):**
   - **Git History & TDD Commit Progression:** `.git` is intentionally absent (`Test-Path '.git' = False`) because current system clock (`2026-12-12`) precedes the `2026-12-14` receipt date. Consequently, Red-Green-Refactor commit history, commit timestamps, and `Co-authored-by:` trailers cannot be verified until initialized on/after `2026-12-14`.
   - **Docker Runtime & `npm audit`:** `docker` CLI, `psql`, and outbound registry network access (`getaddrinfo ENOTFOUND registry.npmjs.org`) are unavailable in this environment.

---

## 2. Requirement-by-Requirement Verification Table (`project details.pdf` pp. 1–4)

| Requirement Area | PDF Requirement | Status | Direct Evidence & Caveats |
| --- | --- | --- | --- |
| **Stack: Backend** | Node.js/TypeScript (NestJS) | **Verified** | `apps/api` NestJS 12 + TypeScript `strict: true` (`npm run typecheck`, `npm run build` pass). |
| **Stack: Database** | Persistent DB (PostgreSQL; never in-memory) | **Verified** | Prisma 7 + `pg` + real PostgreSQL `17.12` binaries (`embedded-postgres`) in dev/test; `postgres:17-alpine` in Compose/CI. |
| **Stack: Frontend** | React, HTML5, CSS3, Tailwind SPA | **Verified** | `apps/web` React 19, Tailwind CSS v4, Vite 8, React Router v7, TanStack Query v5. |
| **Auth Endpoints** | `POST /api/auth/register`, `POST /api/auth/login`, JWT auth | **Verified** | `auth.controller.ts`, `auth.service.ts` (Argon2id, HS256 JWT, `exp`/`iss`/`aud`), `api.integration.spec.ts`. |
| **Event Read Endpoints** | `GET /api/events` (upcoming), `GET /api/events/search` (`name`, `venue`, `category`, date range, price range) under `Events (Protected)` | **Partially Implemented** *(Intentional Policy Divergence)* | All filters (`name`, `venue`, `category`, `dateFrom`/`dateTo`, `minPrice`/`maxPrice` + `q`, `onlyAvailable`, `includePast`) work accurately against PostgreSQL, **but** `GET /api/events`, `/search`, and `/:id` lack `JwtAuthGuard` per `ADR-0004` (public catalog read vs PDF `Events (Protected)` heading). |
| **Event Admin CRUD** | `POST /api/events`, `PUT /api/events/:id`, `DELETE /api/events/:id` (Admin only) | **Verified** | `EventsController` (`@UseGuards(JwtAuthGuard, RolesGuard)`, `@Roles('ADMIN')`); non-admin gets `403`. `DELETE` safely blocks booked events (`409 EVENT_HAS_BOOKINGS`). |
| **Event Model Fields** | Unique ID, unique event code, name, venue, category (`concert`, `conference`, `sports`, `theatre`), date/time, price, seats | **Verified** | `schema.prisma`, `migration.sql` (`events_event_code_upper_key`), `domain.ts` (`normalizeEventCategory` supports singular/plural/theater). |
| **Bookings & Inventory Endpoints** | `POST /api/events/:id/book`, `POST /api/events/:id/add-seats` (Admin), `GET /api/bookings/me`, `POST /api/bookings/:id/cancel` (Owner) | **Verified** | Implemented in `bookings.controller.ts` & `events.controller.ts`. Verified across unit, integration, concurrency, and E2E suites. |
| **Business Rule: Unique Code** | Duplicate add/update rejected with clear error | **Verified** | Normalized uppercase + `events_event_code_upper_key` PG index + transactional lock checks (`409 DUPLICATE_EVENT_CODE`). Proven in 10x create and 5x `PUT` concurrency races. |
| **Business Rule: Ticket Count** | Whole number `>= 1` and `<= availableSeats`; invalid requests don't mutate seats | **Verified** | `@StrictBodyNumber()` + `@IsInt()` + `@Min(1)` + `BookingsService` + PG `CHECK (available_seats >= 0)`. Rejects `0`, `-1`, `1.5`, `true`, `null`, `> availableSeats`. |
| **Business Rule: No Past Events** | Past events (`startsAt <= now`) cannot be booked | **Verified** | `BookingsService.bookTickets` checks `event.starts_at <= now` using `ClockService` inside `FOR UPDATE` tx (`409 EVENT_ALREADY_STARTED`). |
| **Business Rule: Booking Record & Snapshot** | User, event, count, unit/total price at booking time, timestamp, status (`confirmed`/`cancelled`), price immutability | **Verified** | `Booking` model stores `unitPriceCents` & `totalPriceCents` (`Int`); price-change test confirms `$45.50`/`$91` preserved when event updates to `$99`. |
| **Business Rule: Cancellation** | Owner only, before start time, atomic restoration, no double cancel | **Verified** | `BookingsService.cancelBooking` locks `bookings` then `events` (`FOR UPDATE`), verifies `user_id === actor.id` (`403`), `status !== 'CANCELLED'` (`409`), `checked_in_at IS NULL` (`409`), `starts_at > now` (`409`). Proven under 10x concurrent cancel. |
| **Frontend: Auth & Discovery** | Register/login forms, upcoming dashboard, search & filters | **Verified** | `LoginPage`, `RegisterPage`, `LandingPage`, `EventsPage` wired to live API (zero mock arrays). |
| **Frontend: Book & Disabled States** | Book control with ticket selector; disabled if sold out or started | **Verified** | `EventCard` & `EventDetailPage` disable CTA on `isSoldOut`, `STARTED`, `COMPLETED`, `CANCELLED`; `BookingModal` supports validation, review, Back, and idempotent retry. |
| **Frontend: My Bookings & Cancel** | Logged-in bookings list with Cancel when eligible | **Verified** | `MyBookingsPage` renders `Cancel` only when `booking.canCancel` is true; confirmation dialog restores seats and updates UI. |
| **Frontend: Admin UI** | Create, update, delete events, add seats | **Verified** | `AdminEventsPage` + `AdminOverviewPage` + `AdminBookingsPage` + `AdminAuditPage`. |
| **Frontend: Responsive & Design** | HTML5/CSS3/Tailwind/React, visually appealing, responsive | **Verified** | Editorial aesthetic verified visually across all 9 PNG screenshots (`1440px`, `768px`, `375px` zero overflow) and `axe-core` WCAG scan (`0` critical/serious). |
| **Process: TDD & Commit History** | Red-Green-Refactor commit history, AI `Co-authored-by:` trailers (2 blank lines), fresh repo after receipt date (`14 Dec 2026`) | **Blocked** *(Date Gate)* | `.git` is absent (`2026-12-12 < 2026-12-14`). Automated tests exist and pass (aside from intermittent integration worker crash on Run 1), but Git commit progression cannot yet be inspected. |
| **Deliverable: `README.md` & `My AI Usage`** | Project overview, local setup, screenshots, `"My AI Usage"` section | **Partially Implemented** | Strong `README.md` with screenshots and detailed `My AI Usage`; minor inaccuracies in documented throttle defaults (`200`/`20` vs `120`/`15`) and broken Docker seed command (`README.md:87`). |
| **Deliverable: Test Report** | Test results report | **Partially Implemented** | `reports/TEST_REPORT.md` matches live suite counts (`32` unit, `5` integration, `6` concurrency, `2` E2E), though written prior to this run and does not reflect the Run 1 Windows worker crash (`3221226505`). |
| **Deliverable: `prompts/` Raw History** | Unmodified raw AI chat exports of every session | **Partially Implemented** | `prompts/session-f81c0153.jsonl` (`3,031,831` bytes, `1,072` lines) is an unedited transcript up to step `1075`, and `prompts/README.md` transparently discloses sandbox isolation of sibling subagents; however, `prompts/README.md:19,20,32` has a wrong UUID suffix for the Frontend Auditor and predates this Part E session (`feab7866-dec5-4f2a-8c10-7b94a6293fbe`). |
| **Deliverable: Docker / Live URL** | Optional live deployment URL; reproducible container config | **Partially Implemented / Blocked** | No cloud URL claimed (honest `docs/DEPLOYMENT.md`). Dockerfiles & Compose exist, cannot be executed locally (`docker` missing), and `README.md:87` Docker seed command is incompatible with `--omit=dev`. |

---

## 3. Technical Strengths & Architectural Observations

1. **Real Transactional Concurrency Control (`apps/api/src/modules/bookings/bookings.service.ts`):**
   - `bookTickets` locks the target `events` row (`SELECT ... FROM events WHERE id = $1::uuid FOR UPDATE`) *before* inserting `booking_idempotency_keys` (`lines 102–143`), preventing FK crashes on missing events (`404`) and ensuring PostgreSQL `ReadCommitted` row re-evaluation serializes hot-spot seat contention cleanly.
   - `cancelBooking` locks `bookings` (`FOR UPDATE`) before checking ownership/status/check-in, then locks `events` (`FOR UPDATE`), avoiding lock-ordering deadlocks with `bookTickets`/`addSeats` (which never lock existing `bookings`).
   - Database-level `CHECK` constraints (`available_seats >= 0`, `available_seats <= total_seats`, `ticket_count >= 1`, non-negative prices), `ON DELETE RESTRICT` on `bookings`, and `CREATE UNIQUE INDEX "events_event_code_upper_key" ON "events"(UPPER("event_code"))` (`apps/api/prisma/migrations/20261212000000_init/migration.sql`) enforce invariants even against direct SQL mutations.
2. **Exact Minor-Unit Monetary Arithmetic (`packages/shared/src/money.ts`):**
   - Avoids IEEE-754 drift via regex-validated decimal-to-cent string parsing (`parseMajorPriceToCents`), integer multiplication (`calculateBookingTotalCents`), and explicit `MAX_INT4_CENTS` (`2,147,483,647`) protection mapped to `400 BOOKING_TOTAL_TOO_LARGE`.
   - `Booking` snapshots `unitPriceCents` and `totalPriceCents` independently of `Event.ticketPriceCents`.
3. **Strong Input & Auth Hardening:**
   - Custom `@StrictBodyNumber()`, `@StrictQueryNumber()`, `@StrictQueryBoolean()`, `@TrimString()`, and `@MinTrimmedLength()` (`apps/api/src/common/dto/transforms.ts`) neutralize `class-transformer`'s dangerous coercion of `true`/`null`/`""` to numbers.
   - `JwtStrategy.validate` (`apps/api/src/modules/auth/strategies/jwt.strategy.ts:44`) re-queries PostgreSQL on every request, invalidating deleted users and stale JWT role claims immediately; `AuthService` hashes with Argon2id (`memoryCost: 65536`, `timeCost: 3`) and runs constant-time dummy verification on unknown emails.
   - `AdminService.exportBookingsCsv` uses `escapeCsvCell` (`packages/shared/src/csv.ts`) neutralizing leading `=`, `+`, `-`, `@`, `\t`, `\r`, `\n`, and whitespace-prefixed formula payloads.
4. **Cohesive Frontend Engineering (`apps/web/src/`):**
   - Clean separation between TanStack Query server state, React Context auth state (`queryClient.clear()` on login/logout/401), React Hook Form + shared Zod schemas (`@seatharbor/shared`), accessible modal focus trapping (`Dialog.tsx`), and responsive editorial design verified at `375px`, `768px`, and `1440px`.

---

## 4. Technical Weaknesses & Defects Found

### Critical

*None confirmed in core application booking/security logic.*

### High

#### `EVAL-HIGH-01` — Intermittent Vitest Worker Native Crash (`3221226505` / `0xC0000409`) in `npm run test:integration` on Windows
- **File / Scope:** `apps/api/test/integration/api.integration.spec.ts:705-732`, `apps/api/test/helpers/pg-test-harness.ts`
- **Evidence:** On the first clean execution (`task-205`), `npm run test:integration` exited with code `1` (`37321ms`) reporting `4 passed (5), Errors: 1 error`:
  `Error: Worker exited unexpectedly with exit code 3221226505 during started state while running test file C:/Users/Piyush Gupta/Desktop/incubyte project/apps/api/test/integration/api.integration.spec.ts`.
  On the second sequential execution (`task-223`), all `5/5` tests passed (`30573ms`, Vitest `28.55s`).
- **Root Cause Analysis:** Windows status `0xC0000409` (`STATUS_STACK_BUFFER_OVERRUN` / abort trap) inside a Vitest `forks` worker running Node `v24.15.0` with native addons (`argon2`, `pg`, `@embedded-postgres`). Notably, Test 5 (`api.integration.spec.ts:706-732`) dynamically instantiates and closes a second full `AppModule` (opening a second `PrismaService`/`pg.Pool` and `AuthService` Argon2id init) inside the same worker while `ctx` is still open.
- **Impact:** Non-deterministic test suite failures under CI/evaluator runs on Windows.
- **Remediation:** Test isolating the throttler check in a separate spec file (or resetting throttler storage / isolating `AppModule` teardown cleanly before `ctx.stop()`), pin/upgrade Vitest pool config (`pool: 'forks'` single-worker cleanup or `--no-file-parallelism` + native resource teardown checks), and ensure `test:integration` passes reliably across repeated consecutive runs (`10/10` runs).

### Medium

#### `EVAL-MED-01` — Documented Docker Seed Command Fails Under Production Container Image
- **Files:** `README.md:87`, `apps/api/Dockerfile:28-33`, `apps/api/package.json:50`, `apps/api/prisma/seed.ts:5`
- **Evidence:** `README.md:87` instructs: `docker compose exec api sh -c "ALLOW_PROD_SEED=true npx tsx apps/api/prisma/seed.ts"`. However:
  1. `apps/api/Dockerfile:28` builds the `runner` stage using `npm ci --omit=dev`, omitting `tsx` (`apps/api/package.json:50` lists `tsx` in `devDependencies`).
  2. `apps/api/Dockerfile:30-33` does not copy `apps/api/src`, whereas `apps/api/prisma/seed.ts:5` imports `../src/generated/prisma/client.js`.
  3. The container runs as unprivileged `USER node` (`apps/api/Dockerfile:35`), so `npx tsx` cannot cleanly download `tsx` at runtime (especially in restricted/offline containers).
- **Remediation:** Either compile `prisma/seed.ts` into `apps/api/dist/prisma/seed.js` importing `../generated/prisma/client.js` and document `node apps/api/dist/prisma/seed.js`, or document seeding from the host/builder stage.

#### `EVAL-MED-02` — Public `GET /api/events*` Routes Diverge from `Events (Protected)` Heading in `project details.pdf`
- **Files:** `project details.pdf` (p. 1), `apps/api/src/modules/events/events.controller.ts:37-53`, `docs/adr/0004-public-catalog-vs-protected-routes.md`
- **Evidence:** `EventsController.listUpcoming` (`GET /api/events`), `search` (`GET /api/events/search`), and `getOne` (`GET /api/events/:id`) do not apply `@UseGuards(JwtAuthGuard)`. While `ADR-0004` cleanly justifies exposing strictly non-PII catalog reads so the landing/discovery SPA works prior to login, an automated evaluation harness following the literal `Events (Protected)` grouping in `project details.pdf` p. 1 and expecting `401` on unauthenticated `GET /api/events` will observe `200`.
- **Remediation:** Keep `ADR-0004` flagged prominently for evaluators (already documented in `README.md` and `ASSESSMENT_REQUIREMENTS.md`), or verify with assessment expectations if a strict `401` on `GET /api/events` is required.

#### `EVAL-MED-03` — `apps/web/nginx.conf` Asset Regex Shadows `/api/*` Assets and Drops Security Headers
- **File:** `apps/web/nginx.conf:7-28`
- **Evidence:** In Nginx location matching, regex `location ~* \.(?:js|css|svg|png|jpg|jpeg|webp|woff2)$` (`lines 24-28`) takes priority over prefix `location /api/` (`lines 11-18`), so any `/api/` endpoint or Swagger asset ending in `.js`/`.css`/etc. would hit static serving (`404`) instead of proxying to `api:3000`. Additionally, defining `add_header` inside `location ~*` (`lines 26-27`) causes Nginx to drop server-level `X-Frame-Options` and `Referrer-Policy` headers (`lines 8-9`) on static asset responses, and `nginx.conf` defines no `Content-Security-Policy` header for served SPA HTML (`index.html`).
- **Remediation:** Change `location /api/` to `location ^~ /api/` so prefix matching precedes regex locations, repeat security headers (or use a shared `add_header` include), and add an appropriate `Content-Security-Policy` header for the SPA.

#### `EVAL-MED-04` — `trust proxy = 1` Enables `X-Forwarded-For` Rate-Limit Spoofing When API Port `3000` Is Exposed Directly
- **Files:** `apps/api/src/bootstrap.ts:15`, `docker-compose.yml:39-40`
- **Evidence:** `bootstrap.ts:15` sets `expressInstance.set('trust proxy', 1)` unconditionally, while `docker-compose.yml:39-40` publishes `'3000:3000'` directly to the host (bypassing Nginx). A direct caller hitting `:3000` can rotate spoofed `X-Forwarded-For` headers to bypass `@nestjs/throttler`'s per-IP rate limit on `/api/auth/login` and `/api/auth/register`.
- **Remediation:** Gate `trust proxy` behind an explicit environment flag (`TRUST_PROXY=1` when behind a trusted reverse proxy/CDN) and avoid publishing `api:3000` publicly in production Compose overrides when all traffic enters through `web` (`Nginx`).

#### `EVAL-MED-05` — Stale Audit Resolution Claim (`debug.log`), Broken Doc Links, and Module Drift
- **Files:** `debug.log`, `reports/INDEPENDENT_AI_AUDIT.md:100`, `reports/ENGINEERING_EVIDENCE_INDEX.md:13,15,16`, `docs/ARCHITECTURE.md:34,36,46-50,57,118,131`, `docs/adr/0001-modular-monolith-nestjs-prisma-postgres.md:18`, `docs/ENGINEERING_DECISIONS.md:12`, `docs/adr/0006-optional-features-triage.md:20`
- **Evidence:**
  1. `debug.log` (15 lines of Chromium DNS warnings) is still present in the repository root despite `reports/INDEPENDENT_AI_AUDIT.md:100` claiming `removed stray debug.log → Resolved`.
  2. `reports/ENGINEERING_EVIDENCE_INDEX.md` cites three files that do not exist: `docs/adr/0003-booking-idempotency-strategy.md` (actual: `0002-concurrency-and-idempotency-strategy.md`), `docs/adr/0005-integer-cents-money.md` (actual: `0003-monetary-integer-minor-units.md`), and `docs/DESIGN_SYSTEM.md` (missing).
  3. `docs/ARCHITECTURE.md`, `ADR-0001`, `ENGINEERING_DECISIONS.md`, and `ADR-0006` reference `inventory`, `tickets`, `NotificationService`, `Pino/Nest logger`, and `src/styles/tokens.css`, none of which exist in the codebase (`apps/api/src/modules/` has 9 modules; notifications are `Logger.log('[LOCAL_NOTIFICATION] ...')` calls inside `BookingsService`; styling tokens live in `apps/web/src/styles/index.css`).
- **Remediation:** Delete `debug.log`, fix broken file links and module diagrams/lists in `docs/` and `reports/`, and align `prompts/README.md` + `README.md` throttle table (`120`/`15` vs `200`/`20`).

### Low

#### `EVAL-LOW-01` — `AdminService.getAnalytics()` Filters `CONFIRMED` Metrics by `event.status = 'PUBLISHED'` Asymmetric to `CANCELLED` & Ledger
- **File:** `apps/api/src/modules/admin/admin.service.ts:40,45-54,71,119-122`
- **Evidence:** `confirmedAgg` (`line 46`) and `booking_sales` (`line 71`) filter `event.status = 'PUBLISHED'`, whereas `cancelledAgg` (`line 51`) does not filter on `event.status`, and `listAllBookings` displays `CONFIRMED` bookings on `CANCELLED` events. If an admin cancels an event with uncancelled bookings, `confirmedBookings` in `bookingStatusDistribution` drops even though those bookings still hold `status = 'CONFIRMED'` in PostgreSQL. Also `sold_out_events` (`line 40`) counts `CANCELLED` events if `available_seats = 0`.
- **Remediation:** Clarify or align cancelled-event semantics (e.g., expose `activeConfirmedRevenue` vs `cancelledEventBookings`, or filter `sold_out_events` with `status = 'PUBLISHED'`).

#### `EVAL-LOW-02` — `EventsPage` Debounce Timer Can Outlive Intra-Route Navigation
- **File:** `apps/web/src/pages/EventsPage.tsx:100-125`
- **Evidence:** `debounceTimerRef` is cleared in `resetFilters()` and component unmount, but not when `navKey` changes. Typing into `#filter-q` and clicking `Discover` (`/events`) in the Navbar within `220ms` keeps `EventsPage` mounted; the pending timer can then fire and re-apply `draftValuesRef.current` onto the fresh `/events` URL.
- **Remediation:** Clear `debounceTimerRef.current` and `draftValuesRef.current` in a `useEffect` keyed on `navKey` (or when `searchParams` resets externally).

#### `EVAL-LOW-03` — `BookingModal` `initialData` Suppresses Immediate Seat Refresh Within `staleTime` Window
- **File:** `apps/web/src/components/events/BookingModal.tsx:59-63`, `apps/web/src/App.tsx:47`
- **Evidence:** `BookingModalBody` passes `initialData: event` without `initialDataUpdatedAt`, causing TanStack Query to mark the card snapshot fresh for `staleTime` (`10_000ms`) rather than refetching `/events/:id` upon opening the modal. Server `SELECT ... FOR UPDATE` still prevents oversell, and clicking `Back` refetches, so this is a minor UX staleness issue.
- **Remediation:** Pass `refetchOnMount: 'always'` or `initialDataUpdatedAt: 0` on `liveEventQuery`.

#### `EVAL-LOW-04` — `SavedEventsService.getRecommendations` Slices Chronologically Before Affinity Scoring
- **File:** `apps/api/src/modules/saved-events/saved-events.service.ts:96-114`
- **Evidence:** Queries `take: 12` ordered by `startsAt: 'asc'` first and ranks by user category preference in JavaScript afterward. When >12 upcoming events exist, matching-category events further out in time can be excluded before ranking.
- **Remediation:** Query top candidates per preferred category or increase candidate window / rank in SQL.

#### `EVAL-LOW-05` — Admin Can Add Seats to Already-Started / Completed (`PUBLISHED`) Events
- **Files:** `apps/api/src/modules/events/events.service.ts:461-466`, `apps/web/src/pages/admin/AdminEventsPage.tsx:322`
- **Evidence:** `addSeats` rejects `CANCELLED` events (`409 EVENT_CANCELLED`), but permits adding seats when `starts_at <= now` (also visible as an active `+ Seats` button on `COMPLETED` rows in `screenshots/08-admin-events.png`).
- **Remediation:** Decide domain policy explicitly; if past events cannot accept new capacity, reject `starts_at <= now` in `addSeats` and disable the UI button.

#### `EVAL-LOW-06` — Node 24 `DEP0190` Shell Deprecation Warnings & `run-e2e.mjs` Exit Notice
- **Files:** `apps/api/test/helpers/pg-test-harness.ts:103-112`, `scripts/run-e2e.mjs:112-122,161`, `scripts/setup-local-db.mjs:28-49`
- **Evidence:** Passing `shell: process.platform === 'win32'` alongside an args array to `execFileSync` triggers Node 24 `[DEP0190]` warnings on integration, concurrency, and E2E runs; `run-e2e.mjs:161` calls `process.exit(0)` triggering Playwright/Node `SYNCHRONOUS TERMINATION NOTICE`.
- **Remediation:** Resolve `prisma` / `tsx` JS entrypoints from `node_modules` directly with `process.execPath` (as `run-e2e.mjs:132,145` already does for `vite` and `playwright`) and let `main()` return naturally via `process.exitCode`.

#### `EVAL-LOW-07` — Stale Unit Test Mock Setup & Missing `@testing-library/react` Claim
- **Files:** `apps/api/test/unit/events.service.spec.ts:115`, `apps/api/test/unit/audit-and-search.spec.ts:33-39`, `docs/TEST_STRATEGY.md:17`
- **Evidence:** `events.service.spec.ts:115` still sets up `prisma.event.findUnique` (unused since `updateEvent` switched to `tx.$queryRaw`); `audit-and-search.spec.ts:33-39` passes an unused 3rd constructor argument to `EventsService`; and `docs/TEST_STRATEGY.md:17` claims `React Testing Library` whereas `apps/web/test/components.spec.tsx` uses `react-dom/server` `renderToStaticMarkup` (`@testing-library/react` is absent from `package.json`).

### Informational

#### `EVAL-INFO-01` — `prompts/README.md` Subagent UUID Typo & Pre-Part-E Export Snapshot
- **Files:** `prompts/README.md:19,20,32`, `reports/INDEPENDENT_AI_AUDIT.md:5`, `prompts/session-f81c0153.jsonl`
- **Evidence:** `prompts/README.md` lists Frontend Auditor ID as `67dd29f9-05d9-4b6a-bcee-d377cf881aa9` (mixing the parent session's suffix), whereas `reports/INDEPENDENT_AI_AUDIT.md:5` and `prompts/session-f81c0153.jsonl` show `67dd29f9-05d9-4750-ab05-e519516980dc`. Additionally, `session-f81c0153.jsonl` was exported at step `1075` prior to launching this Part E evaluation (`feab7866-dec5-4f2a-8c10-7b94a6293fbe`) and must be refreshed (plus subagent logs copied per `prompts/README.md`) before final submission on/after `2026-12-14`.

#### `EVAL-INFO-02` — E2E Screenshot Timing Artifact in `03-events-discovery-filtered.png`
- **File:** `e2e/seatharbor.spec.ts:78-82`, `screenshots/03-events-discovery-filtered.png`
- **Evidence:** Visual inspection of `screenshots/03-events-discovery-filtered.png` reveals `"Reliability"` inside the keyword box while **2** Conference cards are still rendered (`Showing 2 of 2 events`), because `page.screenshot()` executes before the 220ms input debounce settles (`Midnight Philharmonic` was already hidden by the category dropdown).
- **Remediation:** Wait for `await expect(page.getByText('Frontend Craft & Accessibility Forum')).toBeHidden()` before taking screenshot `03`.

#### `EVAL-INFO-03` — Documented Trade-Offs (SPA `localStorage` JWT, In-Memory Throttler, Local Notification Logs)
- **Files:** `apps/web/src/lib/api.ts:2`, `apps/api/src/app.module.ts:24-33`, `apps/api/src/modules/bookings/bookings.service.ts:333,508`, `docs/SECURITY_THREAT_MODEL.md:34-35`
- **Observation:** Transparently disclosed in documentation with zero fabricated claims.

---

## 5. Exact Executed Test & Command Results (Directly Observed)

All commands executed on **2026-12-12 IST** (`Node.js v24.15.0`, `npm 11.12.1`, PostgreSQL `17.12` via `embedded-postgres`, `SWC_NATIVE_BINDING_CACHE = c:\Users\Piyush Gupta\Desktop\incubyte project\.swc-cache`):

| Command | Exit Code | Observed Duration | Observed Result / Counts |
| --- | ---: | ---: | --- |
| `npm run prisma:generate` | `0` | `7648 ms` | Generated Prisma Client `7.10.1` to `apps/api/src/generated/prisma` (`106ms`). |
| `npm run format:check` | `0` | `2877 ms` | All matched files use Prettier code style. |
| `npm run typecheck` | `0` | `13602 ms` | `tsc --noEmit` passed across `@seatharbor/shared`, `@seatharbor/api`, `@seatharbor/web`. |
| `npm run lint` | `0` | `17068 ms` | ESLint passed (`0` errors, `0` warnings). |
| `npm run build` | `0` | `17707 ms` | Built `@seatharbor/shared`, `@seatharbor/api`, and `@seatharbor/web` (Vite `2423` modules in `1.71s`). |
| `npm run test:unit` | `0` | `11667 ms` | **32 passed, 0 failed, 0 skipped** (`@seatharbor/shared`: `8/8` in `908ms`; `@seatharbor/api`: `20/20` across `6` files in `3.77s`; `@seatharbor/web`: `4/4` in `1.14s`). |
| `npm run test:integration` *(Run 1)* | **`1`** | `37321 ms` | **FAILED — Worker Crash:** `4 passed (5), Errors: 1 error` — `Worker exited unexpectedly with exit code 3221226505` during `api.integration.spec.ts` (`34.89s`). |
| `npm run test:integration` *(Run 2)* | `0` | `30573 ms` | **5 passed (5)** in `28.55s` (`api.integration.spec.ts`: `24603ms`; individual tests: `949ms`, `707ms`, `841ms`, `641ms`, `1628ms`). |
| `npm run test:concurrency` | `0` | `38475 ms` | **6 passed (6)** in `36.56s` (`booking-concurrency.spec.ts`: `32812ms`; `[CONCURRENCY_100_VS_1] total=100 succeeded=1 rejected=99 finalAvailableSeats=0 confirmedBookings=1` in `5581ms`; remaining scenarios: `4016ms`, `567ms`, `411ms`, `3039ms`, `512ms`). |
| `npm run test:e2e` | `0` | `44231 ms` | **2 passed (17.2s)** in Chromium (`Customer journey`: `11.1s`; `Admin journey`: `2.9s`; `axe-core` WCAG checks passed; `screenshots/01..09*.png` generated). |
| `npm audit --audit-level=high` | **`1`** | `< 5 s` | **Blocked offline:** `getaddrinfo ENOTFOUND registry.npmjs.org`. |

---

## 6. Security, Database, Concurrency & Frontend Observations

- **Security:** Helmet headers (`X-Content-Type-Options: nosniff`, production CSP), strict `CORS_ORIGIN` allowlist, Argon2id hashing (`65536` KiB, `t=3`) + constant-time login dummy verification, pinned `HS256` JWT with `iss`/`aud`/`exp` + DB user re-validation in `JwtStrategy.validate`, `@Roles('ADMIN')` + `RolesGuard`, booking owner BOLA checks (`403`), global `ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true })`, custom strict numeric/boolean transforms, sanitized `GlobalExceptionFilter`, CSV injection escaping, and recursive audit-log key redaction are all implemented cleanly. Two real hardening gaps exist in deployment configs: `nginx.conf` regex asset shadowing/header loss (`EVAL-MED-03`) and unconditional `trust proxy = 1` with exposed `:3000` (`EVAL-MED-04`).
- **Database (`schema.prisma`, `migration.sql`, `seed.ts`):** Normalized PostgreSQL 17 schema with integer-cent monetary columns, `CHECK` constraints (`available_seats >= 0`, `available_seats <= total_seats`, `ticket_count >= 1`, prices `>= 0`), `ON DELETE RESTRICT` on `bookings`, `UNIQUE (user_id, key)` on `booking_idempotency_keys`, functional `UPPER(event_code)` unique index, and query-aligned composite indexes. Note that `events_event_code_upper_key` is custom migration SQL outside Prisma schema DSL, requiring `prisma migrate deploy` (not `migrate dev`). `seed.ts` guards against production execution (`ALLOW_PROD_SEED=true`) and aligns seeded capacities with seeded confirmed bookings (`46 + 749 = 795`).
- **Concurrency:** All 6 contention scenarios in `booking-concurrency.spec.ts` run directly via HTTP Supertest against real PostgreSQL `17.12` (`embedded-postgres`) with zero mocked DB transactions, verifying `100 vs 1`, `40 x 2 vs 10`, 10x concurrent idempotent replay + mismatch `409`, 10x simultaneous cancel, concurrent `add-seats` + bookings, concurrent duplicate `POST`/`PUT` event codes, `DELETE` vs `book` race, and 10x concurrent check-in.
- **Frontend:** All customer and admin routes (`LandingPage`, `EventsPage`, `EventDetailPage`, `LoginPage`, `RegisterPage`, `MyBookingsPage`, `TicketDetailPage`, `SavedEventsPage`, `ProfilePage`, `AdminOverviewPage`, `AdminEventsPage`, `AdminBookingsPage`, `AdminAuditPage`) fetch live API endpoints with zero mock data arrays, zero `dangerouslySetInnerHTML`, clean loading/empty/error states, and verified `375px`/`768px`/`1440px` layouts.

---

## 7. Documentation & Submission Artifacts Observations

- **Git & Receipt Date Compliance:** Confirmed `Test-Path '.git'` is `False` on `2026-12-12` (`< 2026-12-14` receipt date). Non-backdating rule is respected so far, leaving Git history creation as a hard gating action on/after `2026-12-14`.
- **`README.md`:** Covers architecture, local & Docker setup, demo credentials, verification commands, embedded screenshots, limitations, and a thorough `My AI Usage` section; update line 87 Docker seed command (`EVAL-MED-01`) and lines 107–108 throttle defaults (`120`/`15`).
- **`prompts/`:** `prompts/session-f81c0153.jsonl` (`3.03 MB`) preserves raw unmodified session history up to step `1075`. Before final Git submission on/after `2026-12-14`, refresh `session-f81c0153.jsonl`, fix the Frontend Auditor ID typo in `prompts/README.md` (`67dd29f9-05d9-4750-ab05-e519516980dc`), and copy sibling subagent `transcript_full.jsonl` files including this evaluator (`feab7866-dec5-4f2a-8c10-7b94a6293fbe`).
- **`reports/` & `docs/`:** Remove stray `debug.log`, fix broken ADR/design-system paths in `reports/ENGINEERING_EVIDENCE_INDEX.md`, synchronize `docs/ARCHITECTURE.md` / `ADR-0001` / `ENGINEERING_DECISIONS.md` / `TEST_STRATEGY.md` with actual module/test names, and record the observed Run 1 integration worker crash investigation cleanly.

---

## 8. Final Readiness Assessment

| Dimension | Assessment | Blocking? |
| --- | --- | --- |
| Core Business Rules, DB Schema & Concurrency | **Strong / Production-Grade** | No |
| Security Controls (Application Layer) | **Strong** *(minor Nginx/proxy config fixes needed)* | No (fix `nginx.conf` + `trust proxy` recommended) |
| Frontend Functionality, UX & Accessibility | **Strong** *(minor debounce/modal refresh polish)* | No |
| Automated Test Reliability | **Needs Investigation** *(1 flaky `0xC0000409` integration worker abort on Run 1; passed on Run 2)* | **Yes** — stabilize `test:integration` repeatability |
| Docker Production Seed & Docs Hygiene | **Needs Cleanup** *(broken `README` seed cmd, stray `debug.log`, stale doc paths)* | **Yes** — clean before final commit |
| Git Repository, TDD Commit History & Raw Subagent Prompts | **Pending External Date Gate (`2026-12-14`)** | **Yes** — blocked until `>= 2026-12-14` |

---

## 9. Post-Evaluation Remediation & Re-Verification Addendum (`2026-12-12 20:36–20:41 IST`)

All actionable reproducible defects flagged in Sections 1, 4, 6, and 7 above were remediated and re-verified immediately after this evaluation:

| Evaluation ID | Resolution Applied | Verification Evidence |
| --- | --- | --- |
| **`EVAL-HIGH-01`** *(High)* | Split Section 10 (`AppModule` #2 rate-limit test) out of `api.integration.spec.ts` into its own standalone suite [`auth-throttle.integration.spec.ts`](file:///C:/Users/Piyush%20Gupta/Desktop/incubyte%20project/apps/api/test/integration/auth-throttle.integration.spec.ts) (`port 5442`), eliminating simultaneous nested `pg.Pool`/`argon2` teardown inside a single Vitest worker on Windows. Replaced `shell: true` + `npx.cmd` in [`pg-test-harness.ts`](file:///C:/Users/Piyush%20Gupta/Desktop/incubyte%20project/apps/api/test/helpers/pg-test-harness.ts) with direct `process.execPath` execution of Prisma CLI. | Executed `npm run test:integration` **3 consecutive times** back-to-back (`54.11s`, `46.83s`, `48.90s`): **all `6/6` tests across both files passed cleanly (`0` crashes, `0` warnings)**. |
| **`EVAL-MED-01`** *(Medium)* | Moved seed implementation to [`apps/api/src/seed.ts`](file:///C:/Users/Piyush%20Gupta/Desktop/incubyte%20project/apps/api/src/seed.ts) (retaining [`apps/api/prisma/seed.ts`](file:///C:/Users/Piyush%20Gupta/Desktop/incubyte%20project/apps/api/prisma/seed.ts) as a thin wrapper) so `npm run build` compiles `apps/api/dist/seed.js` alongside runtime dependencies only. Updated [`README.md`](file:///C:/Users/Piyush%20Gupta/Desktop/incubyte%20project/README.md) Docker seed command to `node apps/api/dist/seed.js`. | Confirmed `Test-Path 'apps/api/dist/seed.js' === True` after `npm run build` (`nest build`). |
| **`EVAL-MED-02`** *(Medium)* | Retained intentional policy divergence under [`ADR-0004`](file:///C:/Users/Piyush%20Gupta/Desktop/incubyte%20project/docs/adr/0004-public-catalog-vs-protected-routes.md) (public non-PII catalog reads, JWT + RBAC/BOLA on all mutations and personal/admin endpoints). | Documented prominently in `README.md`, `ASSESSMENT_REQUIREMENTS.md`, and `FINAL_AI_EVALUATION.md`. |
| **`EVAL-MED-03`** *(Medium)* | Updated [`apps/web/nginx.conf`](file:///C:/Users/Piyush%20Gupta/Desktop/incubyte%20project/apps/web/nginx.conf) to use `location ^~ /api/` (preventing regex asset shadowing), added explicit `Content-Security-Policy`, and preserved security headers inside `location ~*`. | Static inspection verified cleanly (Docker daemon unavailable on host). |
| **`EVAL-MED-04`** *(Medium)* | Gated Express `trust proxy` in [`bootstrap.ts`](file:///C:/Users/Piyush%20Gupta/Desktop/incubyte%20project/apps/api/src/bootstrap.ts) on `TRUST_PROXY=1\|true`, added `TRUST_PROXY=false` to [`.env.example`](file:///C:/Users/Piyush%20Gupta/Desktop/incubyte%20project/.env.example), and restricted [`docker-compose.yml`](file:///C:/Users/Piyush%20Gupta/Desktop/incubyte%20project/docker-compose.yml) API port binding to `127.0.0.1:3000:3000` with documented production reverse-proxy guidance. | Verified via `typecheck`, `build`, `test:integration`, and Compose inspection. |
| **`EVAL-MED-05`** *(Medium)* | Deleted stray `debug.log`; added `finally` cleanup in [`run-e2e.mjs`](file:///C:/Users/Piyush%20Gupta/Desktop/incubyte%20project/scripts/run-e2e.mjs); corrected all broken doc paths in [`ENGINEERING_EVIDENCE_INDEX.md`](file:///C:/Users/Piyush%20Gupta/Desktop/incubyte%20project/reports/ENGINEERING_EVIDENCE_INDEX.md); aligned module lists across [`ARCHITECTURE.md`](file:///C:/Users/Piyush%20Gupta/Desktop/incubyte%20project/docs/ARCHITECTURE.md), `ADR-0001`, `ADR-0006`, and `ENGINEERING_DECISIONS.md`; aligned [`auth.controller.ts`](file:///C:/Users/Piyush%20Gupta/Desktop/incubyte%20project/apps/api/src/modules/auth/auth.controller.ts) fallback (`15`) and [`README.md`](file:///C:/Users/Piyush%20Gupta/Desktop/incubyte%20project/README.md) (`120`/`15`). | `Test-Path 'debug.log' === False` verified post-E2E & DB setup. |
| **`EVAL-LOW-01`..`07` & `EVAL-INFO-01`..`02`** | Filtered `sold_out_events` to `PUBLISHED` and separated ledger status distribution in [`admin.service.ts`](file:///C:/Users/Piyush%20Gupta/Desktop/incubyte%20project/apps/api/src/modules/admin/admin.service.ts); cleared debounce timers on `navKey` in [`EventsPage.tsx`](file:///C:/Users/Piyush%20Gupta/Desktop/incubyte%20project/apps/web/src/pages/EventsPage.tsx); added `initialDataUpdatedAt: 0` in [`BookingModal.tsx`](file:///C:/Users/Piyush%20Gupta/Desktop/incubyte%20project/apps/web/src/components/events/BookingModal.tsx); widened recommendation candidate window (`take: 100`); rejected `addSeats` on started events cleanly in [`events.service.ts`](file:///C:/Users/Piyush%20Gupta/Desktop/incubyte%20project/apps/api/src/modules/events/events.service.ts) + [`AdminEventsPage.tsx`](file:///C:/Users/Piyush%20Gupta/Desktop/incubyte%20project/apps/web/src/pages/admin/AdminEventsPage.tsx) + [`events.service.spec.ts`](file:///C:/Users/Piyush%20Gupta/Desktop/incubyte%20project/apps/api/test/unit/events.service.spec.ts); removed `[DEP0190]` `shell: true` and `process.exit(0)` across test/setup/E2E runners; cleaned stale test mocks & `TEST_STRATEGY.md`; fixed Frontend Auditor UUID & added `feab7866` in [`prompts/README.md`](file:///C:/Users/Piyush%20Gupta/Desktop/incubyte%20project/prompts/README.md); waited for `'Frontend Craft & Accessibility Forum'` hidden before `03-events-discovery-filtered.png`. | Re-ran full suite: `format:check` PASS, `prisma:generate` PASS, `build` PASS, `typecheck` PASS, `lint` PASS, `test:unit` `32/32`, `test:integration` `3x 6/6` PASS, `test:concurrency` `6/6` (`100 vs 1`: `1` `201` / `99` `409` / `0` left in `5316ms`), `test:e2e` `2/2` (`19.9s`), visual re-inspection of regenerated `screenshots/03-events-discovery-filtered.png` (`Showing 1 of 1 events`). |

**Post-Remediation Final Readiness Status:** All engineering, testing stability, security config, UX, and documentation findings are resolved (`0` open Critical or High code/test/documentation defects). Following updated assessment timeline clarification in `GEMINI.md` (receipt date **10 December 2026, 7:53 PM**, submission deadline **13 December 2026, 10:00 PM IST**), all three isolated subagent `.jsonl` exports have been added to `prompts/` (`subagent-frontend-audit-67dd29f9.jsonl`, `subagent-security-audit-8fdc1af3.jsonl`, `subagent-part-e-eval-feab7866.jsonl`), documentation has been aligned to disclose the post-implementation `2026-12-12` Git initialization plainly in `README.md`, and the workspace is ready for local Git commits + user `git push`.
