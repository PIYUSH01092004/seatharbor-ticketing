# Independent AI Adversarial Audit Report — SeatHarbor

> **Audit Scope & Methodology:**  
> Conducted under Master Instruction **Part B (Independent AI Review & Adversarial Evaluation)** prior to final delivery. Two isolated read-only research auditor agents with independent scopes inspected the source code, database migrations, infrastructure configs, CI workflow, test suites, documentation, and rendered screenshots against `project details.pdf` (pp. 1–4) and the 15 adversarial scenarios in Part B2:
> 1. **Frontend, Accessibility, Architecture & QA Auditor** (`67dd29f9-05d9-4750-ab05-e519516980dc`)
> 2. **Backend, Database, Concurrency & Security Auditor** (`8fdc1af3-a9ae-4396-8721-16233299347e`)
>
> All reproducible defects discovered during the audit were remediated and re-verified against TypeScript, ESLint, Prettier, unit tests (`32/32`), real PostgreSQL integration tests (`5/5`), real PostgreSQL concurrency tests (`6/6`), and Playwright browser E2E + `axe-core` accessibility verification (`2/2`) on **2026-12-12 01:19–01:22 IST**.

---

## Executive Summary

| Severity | Frontend / Infra / QA | Backend / DB / Security | Total | Resolved | Documented / Accepted Policy |
|---|---:|---:|---:|---:|---:|
| **Critical** | 3 (`CRIT-01`..`CRIT-03`) | 0 | 3 | 3 | 0 |
| **High** | 6 (`HIGH-01`..`HIGH-06`) | 11 (`BE-01`..`BE-11`) | 17 | 16 | 1 (`BE-10`) |
| **Medium** | 9 (`MED-01`..`MED-09`) | 9 (`BE-12`..`BE-20`) | 18 | 17 | 1 (`BE-20`) |
| **Low** | 2 (`LOW-01`..`LOW-02`) | 6 (`BE-21`..`BE-26`) | 8 | 8 | 0 |
| **Informational** | 2 (`INFO-01`..`INFO-02`) | 1 (`BE-27`) | 3 | 3 | 0 |
| **Total** | **22** | **27** | **49** | **47** | **2** |

---

## Part 1: Frontend, Infrastructure, Architecture & QA Findings

### Critical Findings

#### CRIT-01 — `Dialog` re-runs focus trap on every parent re-render, hijacking keyboard focus on every keystroke in modals
- **Severity:** Critical
- **Affected Files:** `apps/web/src/components/ui/Dialog.tsx`
- **Technical Explanation:** `Dialog` included `onClose` in its focus-management `useEffect` dependency array while callers passed inline callbacks and parent modal states re-rendered on keystrokes.
- **Resolution Status:** `Resolved`
- **Correction & Verification Evidence:** Stored `onClose` in `onCloseRef` synchronized via dedicated effect, scoped the focus trap + body-scroll lock effect strictly to `[open]`, and restricted focusable selectors to `:not([disabled])`. Verified via `e2e/seatharbor.spec.ts` Admin journey using real keystroke simulation (`pressSequentially(' II')`) inside the Edit Event dialog (`toBeFocused()` passes cleanly).

#### CRIT-02 — CI pipeline fails on clean checkout because `typecheck`, `lint`, and tests run before `@seatharbor/shared` is built
- **Severity:** Critical
- **Affected Files:** `.github/workflows/ci.yml`
- **Technical Explanation:** `@seatharbor/shared` exports compiled artifacts from gitignored `dist/`, yet CI ran `typecheck`, `lint`, and tests prior to building `@seatharbor/shared`.
- **Resolution Status:** `Resolved`
- **Correction & Verification Evidence:** Updated `.github/workflows/ci.yml` to run `npm run build --workspace=@seatharbor/shared`, `npm run prisma:generate`, `npm run db:migrate:deploy`, `npm run format:check`, and added `.prettierignore` excluding generated Prisma output. Verified `prisma:generate && format:check && typecheck && lint` locally end-to-end.

#### CRIT-03 — Docker Compose API container fails on startup migrations (`prisma` and `dotenv` omitted from production runner image)
- **Severity:** Critical
- **Affected Files:** `apps/api/package.json`, `apps/api/Dockerfile`, `docker-compose.yml`
- **Technical Explanation:** `docker-compose.yml` invoked `prisma migrate deploy` in the `runner` stage where `--omit=dev` stripped `prisma` and `dotenv`. Also removed stale `COPY apps/api/src/generated`.
- **Resolution Status:** `Resolved`
- **Correction & Verification Evidence:** Moved `prisma` and `dotenv` into `dependencies` in `apps/api/package.json` and cleaned `apps/api/Dockerfile` `COPY` layers (`docker` CLI absent on current Windows host — noted in `docs/DEPLOYMENT.md`).

### High Findings

#### HIGH-01 — `EventsPage` URL query param desync for `onlyAvailable` and `includePast` checkboxes
- **Severity:** High
- **Affected Files:** `apps/web/src/pages/EventsPage.tsx`
- **Resolution Status:** `Resolved`
- **Correction & Verification Evidence:** Removed stale long-lived checkbox `useState` copies; checkboxes derive directly from `searchParams` paired with navigation-key-scoped optimistic toggle feedback and `flushSync` URL updates (`e2e/seatharbor.spec.ts` verifies toggling both checkboxes, clicking main-nav `Discover`, and confirming URL & checkbox reset cleanly).

#### HIGH-02 — `AuthProvider` never clears React Query cache on `logout` or user switch (cross-account data leak)
- **Severity:** High
- **Affected Files:** `apps/web/src/lib/auth.tsx`, `apps/web/src/lib/api.ts`
- **Resolution Status:** `Resolved`
- **Correction & Verification Evidence:** Injected `useQueryClient()` into `AuthProvider`, calling `queryClient.clear()` on `logout()`, `loginWithResponse()`, initial token failure, and any `401` response with an active token via `registerUnauthorizedHandler`. Verified in `apps/web` build, typecheck, and E2E customer -> admin session transition.

#### HIGH-03 — `AdminEventsPage` Create & Edit Event modals have missing fields, missing error rendering, and schema mismatches
- **Severity:** High
- **Affected Files:** `apps/web/src/pages/admin/AdminEventsPage.tsx`, `packages/shared/src/schemas.ts`, `packages/shared/src/money.ts`
- **Resolution Status:** `Resolved`
- **Correction & Verification Evidence:** Unified `createEventSchema` and `updateEventSchema` in `packages/shared/src/schemas.ts` matching backend DTO validation (`description`, `organizer`, `imageUrl` accepting `/images/...` and empty clearing, 2-decimal `ticketPrice`, `MAX_TICKETS_PER_REQUEST`). Converted Admin Edit Event modal to `useForm` + `zodResolver(updateEventSchema)`, exposed all fields (`organizer`, `imageUrl`, `description`), and added `role="alert"` inline errors + `aria-invalid`/`aria-describedby` across every field. Verified via `@seatharbor/shared` unit tests and Playwright E2E Admin CRUD.

#### HIGH-04 — Missing `.dockerignore` leaks `.env` / host `node_modules` into Docker build context; `nginx.conf` lacks `/api` proxy
- **Severity:** High
- **Affected Files:** `.dockerignore`, `apps/web/nginx.conf`, `docker-compose.yml`
- **Resolution Status:** `Resolved`
- **Correction & Verification Evidence:** Added root `.dockerignore`, configured `/api/` reverse proxy and security headers (`X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`) in `apps/web/nginx.conf`, and switched Compose web `VITE_API_URL` build arg to relative `/api`.

#### HIGH-05 — `EventsPage` UTC date filter mismatch with local-time display & uncaught `RangeError` crash on malformed date query param
- **Severity:** High
- **Affected Files:** `apps/web/src/pages/EventsPage.tsx`, `apps/web/src/App.tsx`
- **Resolution Status:** `Resolved`
- **Correction & Verification Evidence:** Added strict `localDateBoundaryToIso()` calendar parsing validating year/month/day without throwing `RangeError` and converting local day bounds cleanly to UTC ISO, plus an explicit UI React `ErrorBoundary` wrapping `App`.

#### HIGH-06 — Missing Mandatory Assessment Deliverables (`README.md`, `prompts/`, `reports/TEST_REPORT.md`)
- **Severity:** High
- **Affected Files:** `README.md`, `prompts/`, `reports/TEST_REPORT.md`, `docs/ASSESSMENT_REQUIREMENTS.md`
- **Resolution Status:** `Resolved`
- **Correction & Verification Evidence:** Authored complete `README.md` (with `My AI Usage` & screenshots), `reports/TEST_REPORT.md`, updated `docs/ASSESSMENT_REQUIREMENTS.md`, and exported unmodified raw session JSONL logs to `prompts/`.

### Medium, Low & Informational Findings (Frontend / QA)

- **MED-01** (`Dialog.tsx`): Added `useId()` for `aria-labelledby`/`aria-describedby`, `max-h-[90vh] overflow-y-auto`, and body scroll lock while open → **`Resolved`** (verified build/typecheck/E2E dialog).
- **MED-02** (`Toast.tsx`): Switched container to mobile-safe `left-4 right-4 sm:left-auto sm:w-full sm:max-w-sm` and disabled auto-dismiss on `tone === 'error'` alerts (`role="alert"`) → **`Resolved`** (verified build/typecheck).
- **MED-03** (`EventsPage.tsx`): Added unified atomic 220ms debounced text/price draft flushing, `step="0.01"` inputs, and immediate inline range validation before firing queries → **`Resolved`** (verified in `e2e/seatharbor.spec.ts` `500` vs `100` price alert test).
- **MED-04** (`EventCard.tsx`, `EventDetailPage.tsx`, `RegisterPage.tsx`, `Layout.tsx`, `Navbar.tsx`): Replaced `<dl>` without `<dt>` in `EventCard` with accessible `<ul>` (`components.spec.tsx`), darkened `#868C98` to `#5C626E`, linked `#reg-password-hint` in `aria-describedby`, added per-route `document.title`, hid footer `"Sign In"` while signed in, added `Escape` dismissal for mobile nav → **`Resolved`**.
- **MED-05** (`BookingModal.tsx`, `App.tsx`, `LoginPage.tsx`, `RegisterPage.tsx`, `EventDetailPage.tsx`): Added `generateSafeUuid()` fallback, inline invalid quantity alerts, live seat query sync on `Back`, `state={{ from }}` preservation across `RequireAuth` and `LoginPage <-> RegisterPage` (plus `?tickets=`), and raised client max from 100 to available/INT4 bounds → **`Resolved`** (verified E2E inline `0` alert & `Back` flow).
- **MED-06** (`AdminEventsPage.tsx`, `MyBookingsPage.tsx`, `States.tsx`): Reset `seatsForm` on modal open, decremented page on deleting/cancelling last row of page > 1, disabled `Delete` on events with `bookingCount > 0` (`08-admin-events.png`), and kept `PaginationControls` rendered when `page > totalPages` → **`Resolved`**.
- **MED-07** (`MyBookingsPage.tsx`, `TicketDetailPage.tsx`, `DigitalTicketPass.tsx`, `EventDetailPage.tsx`, `SavedEventsPage.tsx`): Retained Cancel dialog with inline error on failure + locked `Keep Booking`, added status-specific empty states, cancelled-event banners & `Void Pass` QR overlay (`components.spec.tsx`), dynamic Admin vs Customer back links & check-in invalidations, 2-step image error fallback (`categorySvg` -> icon), and `['recommendations']` invalidation/error toasts on save toggle → **`Resolved`**.
- **MED-08** (`AdminOverviewPage.tsx`, `apps/api/prisma/seed.ts`): Fixed `"1 event"` grammar and reconciled seed event capacities against seeded confirmed bookings (`46 + 749 = 795` verified visually in `07-admin-overview.png`) → **`Resolved`**.
- **MED-09** (`AdminAuditPage.tsx`, `AdminBookingsPage.tsx`, `admin.controller.ts`): Implemented `q` & `status` filtering on Bookings Ledger and `q` & `action` filtering on Audit Timeline, plus detailed HTTP error extraction on CSV export → **`Resolved`** (verified in `api.integration.spec.ts` and `e2e/seatharbor.spec.ts`).
- **LOW-01** (`Button.tsx`, `conference-design.svg`, `LandingPage.tsx`): Neutral high-contrast disabled primary button (`components.spec.tsx`, `01-landing-desktop.png`), dedicated `conference-design.svg` artwork, and `shrink-0 whitespace-nowrap` `"View all events"` (`02-landing-mobile.png`) → **`Resolved`**.
- **LOW-02** (`auth.dto.ts`, stray `debug.log`): Trimmed auth DTO inputs and removed stray `debug.log` → **`Resolved`**.
- **INFO-01** (`apps/web/test/components.spec.tsx`, `e2e/seatharbor.spec.ts`): Added frontend Vitest component suite (`4/4` tests) and expanded E2E coverage for `/saved`, `/profile`, `BookingModal` `Back` + validation, Dialog `pressSequentially`, CSV export download, and mobile responsive views → **`Resolved`**.
- **INFO-02** (`docs/`): Synchronized `ASSESSMENT_REQUIREMENTS.md`, `SECURITY_THREAT_MODEL.md`, `API_CONTRACT.md`, `ENGINEERING_DECISIONS.md` → **`Resolved`**.

---

## Part 2: Backend, Database, Concurrency & Security Findings

### High Findings

#### BE-01 — `Idempotency-Key` insert executes before `Event` existence check, crashing with `500` (`23503` FK violation)
- **Severity:** High
- **Resolution Status:** `Resolved`
- **Correction & Verification Evidence:** Updated `BookingsService.bookTickets` (`apps/api/src/modules/bookings/bookings.service.ts`) to lock `events` (`SELECT ... FOR UPDATE`) and throw `404 EVENT_NOT_FOUND` *before* touching `booking_idempotency_keys`. Proven by `api.integration.spec.ts` test #5 (`POST /api/events/00000000-0000-4000-8000-000000000000/book` with `Idempotency-Key` returns `404`).

#### BE-02 — Expired `Idempotency-Key` records are never checked, purged, or rotated (`expiresAt` is dead code)
- **Severity:** High
- **Resolution Status:** `Resolved`
- **Correction & Verification Evidence:** Added `DELETE FROM booking_idempotency_keys WHERE user_id = $1::uuid AND key = $2 AND expires_at <= $3` inside `bookTickets` transaction prior to claim. Proven in `api.integration.spec.ts` test #5 (key forced past `expiresAt` cleanly allows fresh booking with new payload).

#### BE-03 — Idempotency fallback allows duplicate booking when `existing` is null or `responseBody` is null
- **Severity:** High
- **Resolution Status:** `Resolved`
- **Correction & Verification Evidence:** Replaced fall-through with bounded 3-iteration retry when `!existing` and explicit `409 Conflict` (`IDEMPOTENCY_IN_PROGRESS`) when `existing.responseBody === null`. Proven in `api.integration.spec.ts` test #5.

#### BE-04 — `DELETE /api/events/:id` has a TOCTOU race with concurrent `POST /api/events/:id/book`, causing `500`
- **Severity:** High
- **Resolution Status:** `Resolved`
- **Correction & Verification Evidence:** Wrapped `EventsService.deleteEvent` in `prisma.$transaction` with `SELECT ... FROM events WHERE id = $1::uuid FOR UPDATE`, booking count check, delete, and atomic audit log. Proven by `booking-concurrency.spec.ts` Scenario 9 (concurrent `DELETE` vs `book` yields zero `500`s).

#### BE-05 — PostgreSQL `INT4` integer overflow (`500`) on `Booking.totalPriceCents` for valid high-price / multi-ticket bookings
- **Severity:** High
- **Resolution Status:** `Resolved`
- **Correction & Verification Evidence:** Enforced `MAX_INT4_CENTS = 2_147_483_647` in `packages/shared/src/money.ts` (`calculateBookingTotalCents`), mapped to `400 BOOKING_TOTAL_TOO_LARGE` in `BookingsService.bookTickets`. Proven by `packages/shared/test/shared.spec.ts` and `api.integration.spec.ts` (`$1,000,000 * 22` -> `400`).

#### BE-06 — Hardcoded `@Max(100)` ticket limit violates PDF business rule ("must not exceed the seats available")
- **Severity:** High
- **Resolution Status:** `Resolved`
- **Correction & Verification Evidence:** Raised DTO and service ticket ceiling to `MAX_TICKETS_PER_REQUEST = 500_000` (matching max event capacity); proven in `api.integration.spec.ts` (`120` tickets on `200`-seat event -> `201`, `150` tickets on remaining `80` seats -> `409 INSUFFICIENT_SEATS`).

#### BE-07 — `@Type(() => Number)` coerces `true`, `false`, `null`, `""`, and `[n]` to valid numbers in JSON DTOs
- **Severity:** High
- **Resolution Status:** `Resolved`
- **Correction & Verification Evidence:** Replaced `@Type(() => Number)` across DTOs with `@StrictBodyNumber()`, `@StrictQueryNumber()`, and `@StrictQueryBoolean()` in `apps/api/src/common/dto/transforms.ts`. Proven in `api.integration.spec.ts` (`{ tickets: true }`, `{ tickets: null }`, `{ ticketPrice: null }`, `?includePast=bogus` all return `400`).

#### BE-08 — `GlobalExceptionFilter` returns `500` for malformed JSON (`SyntaxError`), `PayloadTooLargeError`, and unhandled Prisma/PG codes
- **Severity:** High
- **Resolution Status:** `Resolved`
- **Correction & Verification Evidence:** Updated `apps/api/src/common/filters/global-exception.filter.ts` to handle `entity.parse.failed` (`400`), `entity.too.large` (`413`), and DB codes `P2003`/`23503`, `P2010` inner `meta.code`, `22003`, and `40001`/`40P01`. Proven via malformed JSON test in `api.integration.spec.ts` (`400`).

#### BE-09 — `api.integration.spec.ts` rate-limit test is broken by shared in-memory throttler state across tests
- **Severity:** High
- **Resolution Status:** `Resolved`
- **Correction & Verification Evidence:** Isolated the `429 RATE_LIMIT_EXCEEDED` test inside a dedicated temporary Nest application instance with safe numeric env parsing (`getAuthThrottleLimit`) in `AuthController`. Passes deterministically (`5/5` integration tests passed).

#### BE-10 — Public catalog `GET /api/events*` (ADR-0004) vs `Events (Protected)` heading in `project details.pdf`
- **Severity:** High (Architectural Alignment Flag)
- **Resolution Status:** `Documented / Intentional Design Decision (ADR-0004)`
- **Explanation & Evidence:** Preserved `ADR-0004` so guests can browse Landing, Event Discovery, Search, and Event Details (mandated by Master Prompt Part 5.1) while keeping strictly zero user/admin PII on public routes and strictly JWT-protecting all write/booking/profile/admin endpoints. Documented explicitly in `README.md`, `docs/ASSESSMENT_REQUIREMENTS.md`, `docs/ENGINEERING_DECISIONS.md`, and `docs/adr/0004-public-catalog-vs-protected-routes.md`.

#### BE-11 — Hardcoded production `JWT_SECRET` fallback in `docker-compose.yml`
- **Severity:** High
- **Resolution Status:** `Resolved`
- **Correction & Verification Evidence:** Replaced insecure fallback with required fail-fast `${JWT_SECRET:?JWT_SECRET must be set}` in `docker-compose.yml`.

### Medium, Low & Informational Findings (Backend / Security / Concurrency)

- **BE-12** (`bookings.service.ts`, `lifecycle.ts`): `checkInByReference` now rejects `event.status === 'CANCELLED'` (`409 EVENT_CANCELLED`), and `cancelBooking` + `canCancelBooking` reject cancellation after `checkedInAt` is set (`409 TICKET_ALREADY_CHECKED_IN`) → **`Resolved`** (proven in `shared.spec.ts` & `api.integration.spec.ts`).
- **BE-13** (`auth.dto.ts`, `events.dto.ts`, `transforms.ts`): Added `@TrimString()` & `@MinTrimmedLength(8)` rejecting blank `"   "` names, venues, and whitespace-only passwords → **`Resolved`** (proven in `api.integration.spec.ts`).
- **BE-14** (`bookings.service.ts`): Idempotent replays now hydrate current `status`, `checkedInAt`, `cancelledAt`, and `canCancel` from `bookings` when `bookingId` exists → **`Resolved`**.
- **BE-15** (`events.service.ts`, `auth.service.ts`): Wrapped `createEvent`, `updateEvent` (`FOR UPDATE` + `P2002` catch + clearable `imageUrl`), `deleteEvent` (`FOR UPDATE`), and `register` alongside their `AuditLog` writes inside atomic transactions → **`Resolved`** (proven in `booking-concurrency.spec.ts` Scenario 8 & 9).
- **BE-16** (`events.service.ts`, `events.dto.ts`): Normalized date-only `dateTo`/`endDate` to `23:59:59.999Z`, separated `includeCancelled` from `includePast`, and enforced `@StrictQueryBoolean()` → **`Resolved`** (proven in `api.integration.spec.ts`).
- **BE-17** (`admin.service.ts`): Refactored `getAnalytics` to CTE-based SQL `GROUP BY` excluding bookings on `CANCELLED` events from confirmed revenue → **`Resolved`** (proven in `api.integration.spec.ts`).
- **BE-18** (`events.controller.ts`, `events.service.ts`): Aligned `POST /api/events/:id/add-seats` to `@HttpCode(HttpStatus.OK)` (`200`) and guarded against `CANCELLED` events (`409 EVENT_CANCELLED`) → **`Resolved`** (proven in `api.integration.spec.ts`).
- **BE-19** (`auth.service.ts`): Caught `P2002` inside `AuthService.register` to always emit `409 EMAIL_ALREADY_EXISTS` → **`Resolved`**.
- **BE-20** (`schema.prisma`, `migration.sql`): Hand-authored `events_event_code_upper_key` functional index → **`Documented / Managed Migration Constraint`** (production/CI workflows use `prisma migrate deploy`; functional uppercase index enforcement is verified directly in real PG integration and concurrency duplicate-code tests).
- **BE-21** (`auth.service.ts`): Added `OnModuleInit` dummy Argon2id verification on missing-email logins for constant-time auth behavior → **`Resolved`**.
- **BE-22** (`admin.service.ts`, `csv.ts`): Hardened `escapeCsvCell` against `\n` and leading whitespace formula prefixes (`shared.spec.ts`) and raised CSV row query cap from `5,000` to `50,000` → **`Resolved`**.
- **BE-23** (`auth.controller.ts`, `bootstrap.ts`): Added safe positive integer parsing in `getAuthThrottleLimit()` and enabled Express `trust proxy` (`1`) in `bootstrap.ts` → **`Resolved`**.
- **BE-24** (`bookings.service.ts`): Expanded `bookingReference` entropy to `randomBytes(6)` with bounded `P2002` collision retries → **`Resolved`**.
- **BE-25** (`packages/shared/src/schemas.ts`, `AdminEventsPage.tsx`): Aligned shared schemas with backend DTOs and wired Zod validation to Edit Event modal → **`Resolved`**.
- **BE-26** (`saved-events.service.ts`, `saved-events.service.spec.ts`): Caught `P2003` race in `saveEvent` and added unit + integration coverage for `SavedEventsService` → **`Resolved`**.
- **BE-27** (`DOMAIN_MODEL.md`, `API_CONTRACT.md`): Removed unedited scratch text and synced API documentation → **`Resolved`**.
