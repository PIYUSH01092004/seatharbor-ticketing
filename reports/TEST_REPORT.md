# Automated Test & Verification Report — SeatHarbor

- **Execution Date:** `2026-12-12 20:36–20:41 IST` (`2026-12-12T15:06–15:10Z`)
- **Environment:** Windows 11 (`x64`), Node.js `v24.15.0`, npm `11.12.1`, PostgreSQL `17.12` (local real PostgreSQL engine via `embedded-postgres` over TCP), Playwright `1.66.0` Chromium (`@axe-core/playwright` `4.14.1`)
- **Database Verification Policy:** Zero mocked databases in integration, concurrency, or E2E verification; Prisma migrations, SQL `CHECK` constraints, `SELECT ... FOR UPDATE`, and transactions ran against live PostgreSQL `17.12`.

---

## 1. Execution Summary (Post-Remediation Final Verification Run)

| Check / Suite | Scope | Passed | Failed | Skipped | Duration | Result |
|---|---|---:|---:|---:|---:|---|
| `npm run prisma:generate` | Prisma 7 client generation (`postgres`) | — | — | — | `138ms` generate | **PASS** |
| `npm run format:check` | Prettier code style check | — | — | — | ~2s | **PASS** |
| `npm run build` | Compiled `@seatharbor/shared`, `apps/api` (incl. `dist/start.js` & `dist/seed.js`), `apps/web` (`2423` modules) | — | — | — | `659ms` Vite | **PASS** |
| `npm run typecheck` | Strict TS (`shared`, `api`, `web`) | — | — | — | ~8s | **PASS** |
| `npm run lint` | ESLint (`@eslint/js`, `jsx-a11y`, `react-hooks`) | — | — | — | ~4s | **PASS** |
| `npm run test:unit` (`@seatharbor/shared`) | Domain, money, CSV, lifecycle, schemas (`packages/shared/test/shared.spec.ts`) | 8 | 0 | 0 | `376ms` | **PASS** |
| `npm run test:unit` (`@seatharbor/api`) | Auth, Events, Bookings, Idempotency, SavedEvents, Audit/Search, Startup & E2E Reset (`apps/api/test/unit/*.spec.ts`) | 24 | 0 | 0 | `1.87s` | **PASS** |
| `npm run test:unit` (`@seatharbor/web`) | React component SSR & a11y markup (`apps/web/test/components.spec.tsx`) | 4 | 0 | 0 | `623ms` | **PASS** |
| `npm run test:integration` | Full Nest HTTP + real PostgreSQL API, adversarial security & rate-limit specs across 2 files (`api.integration.spec.ts`, `auth-throttle.integration.spec.ts`), verified **3/3 consecutive runs** | 6 | 0 | 0 | `54.11s` / `46.83s` / `48.90s` | **PASS (3/3)** |
| `npm run test:concurrency` | Real PostgreSQL multi-request lock, race & idempotency proofs (`booking-concurrency.spec.ts`) | 6 | 0 | 0 | `18.02s` (`ci-sim`) | **PASS** |
| `npm run test:e2e` | Chromium browser customer + admin + `axe-core` + screenshots (`e2e/seatharbor.spec.ts`), verified cleanly directly after `test:concurrency` on shared `TEST_DATABASE_URL` | 2 | 0 | 0 | `17.4s` | **PASS** |
| **Total Automated Test Cases** | **All Unit, Integration, Concurrency & E2E Suites** | **50** | **0** | **0** | **Full suite green** | **ALL PASS** |

> **Stability Investigation Note (`EVAL-HIGH-01`):** During an earlier single-worker pre-remediation Part E check, `api.integration.spec.ts` experienced an intermittent Windows Vitest worker abort (`exit code 3221226505`) while tearing down a second simultaneous inline `AppModule` instance in test #5. Splitting rate-limit verification cleanly into [`apps/api/test/integration/auth-throttle.integration.spec.ts`](file:///C:/Users/Piyush%20Gupta/Desktop/incubyte%20project/apps/api/test/integration/auth-throttle.integration.spec.ts) and invoking Prisma CLI directly via `process.execPath` resolved the issue completely, verified across **3/3 consecutive clean runs (`6/6` tests each)**.
> **Statement/Branch Coverage Note:** `@vitest/coverage-v8` is not installed in the dependency lockfile, so synthetic statement coverage percentages are **not** fabricated. Functional verification spans every mandatory assessment rule plus all 15 Part B2 adversarial scenarios across real PostgreSQL and browser E2E execution.  
> **Dependency Vulnerability Audit Note:** Running `npm audit --audit-level=high` inside the restricted network sandbox failed with `getaddrinfo ENOTFOUND registry.npmjs.org` (`Not Verified` offline); manual review of dependencies shows active maintained majors (`NestJS 12`, `Prisma 7`, `React 19`, `Vite 8`, `Argon2 0.45`, `Helmet 9`).

---

## 2. Measured Concurrency Stress-Test Results (Real PostgreSQL)

Command executed: `npm run test:concurrency` (`apps/api/test/concurrency/booking-concurrency.spec.ts`, running against dedicated real PostgreSQL `17.12` on port `5442`):

| Scenario | Workload | Measured Outcome | Invariant Verified |
|---|---|---|---|
| **Scenario 1: 100 vs 1** | `100` concurrent `POST /api/events/:id/book` requests (`{ "tickets": 1 }`) across `25` users against `availableSeats = 1` | `total=100`, `succeeded=1` (`201`), `rejected=99` (`409`), `finalAvailableSeats=0`, `confirmedBookings=1` (`5316ms`) | **Zero overselling; zero negative inventory** |
| **Scenario 2: Batch Contention** | `40` concurrent `POST /api/events/:id/book` requests (`{ "tickets": 2 }`) against `availableSeats = 10` | `5` succeeded (`201`), `35` rejected (`409`), `finalAvailableSeats=0`, `SUM(ticketCount)=10` (`4011ms`) | **Atomic batch deduction (`5 × 2 = 10`)** |
| **Scenario 3 & 4: Idempotent Retries** | `10` parallel requests sharing identical `Idempotency-Key` & `{ tickets: 2 }`, then reuse with `{ tickets: 3 }` | All `10` return identical `bookingReference` (`1` DB booking, `8/10` seats left); mismatched payload returns `409 IDEMPOTENCY_KEY_CONFLICT` (`655ms`) | **Single booking created; conflict guard enforced** |
| **Scenario 5: Concurrent Double Cancel** | `10` simultaneous `POST /api/bookings/:id/cancel` requests on a 3-ticket booking | `1` succeeded (`200`), `9` rejected (`409`), `availableSeats` restored from `7` to `10` once (`569ms`) | **Zero double inventory restoration** |
| **Scenario 6 & 7: Mixed Capacity & Code Race** | `20` concurrent bookings + concurrent `add-seats (5)` starting at `5` seats; plus `10` concurrent creates sharing `RACE-CODE-1` / `race-code-1` | `totalSeats = 10`, `10 - availableSeats === SUM(confirmed ticketCount)`; `1` create `201`, `9` fail `409` (`3111ms`) | **Seat ledger conserved; case-insensitive uniqueness enforced** |
| **Scenario 8, 9 & 10: Admin & Check-In Races** | `5` concurrent `PUT` updates colliding on `COLLIDE-PUT`; concurrent `DELETE` vs `book`; `10` concurrent check-ins | `PUT`: `1` `200`, `4` `409 DUPLICATE_EVENT_CODE`; `DELETE vs book`: zero `500` FK errors; check-in: `1` `200`, `9` `409` (`519ms`) | **Zero TOCTOU 500s; single-use ticket check-in enforced** |

---

## 3. Exact Commands to Reproduce

```powershell
# Note: On restricted Windows sandboxes for SWC native binding cache:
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
