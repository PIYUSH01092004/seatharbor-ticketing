# Implementation Plan — SeatHarbor

## Phase Checklist & Execution Order

### Phase 0: Workspace & Environment Verification *(Completed)*
- Read `project details.pdf` (pages 1–4) completely.
- Verify Node.js `v24.15.0`, npm `11.12.1`, Git `2.53.0.windows.2`, Chrome/Edge.
- Document missing local `docker` / `psql` and assessment timeline (received `10 Dec 2026, 7:53 PM`; deadline `13 Dec 2026, 10:00 PM IST`).

### Phase 1: Research, Architecture & Design Planning *(In Progress -> Completing Now)*
- Write `docs/ASSESSMENT_REQUIREMENTS.md`, `docs/RESEARCH.md`, `docs/ARCHITECTURE.md`, `docs/DOMAIN_MODEL.md`, `docs/API_CONTRACT.md`, `docs/TEST_STRATEGY.md`, `docs/SECURITY_THREAT_MODEL.md`, `docs/IMPLEMENTATION_PLAN.md`, `docs/ENGINEERING_DECISIONS.md`, and ADRs in `docs/adr/`.

### Phase 2: Project Foundation & PostgreSQL Infrastructure
- Scaffold npm workspaces monorepo (`packages/shared`, `apps/api`, `apps/web`).
- Configure TypeScript strict configs, ESLint, Prettier, `.env.example`, `.gitignore`.
- Create `docker-compose.yml` (`postgres:17-alpine`, `api`, `web`), `apps/api/Dockerfile`, `apps/web/Dockerfile`, and `.github/workflows/ci.yml`.
- Build local genuine PostgreSQL manager (`scripts/local-pg.mjs` via `embedded-postgres`) so local dev, migrations, and test suites automatically run against real PostgreSQL binaries when no external `DATABASE_URL` is configured.
- Author Prisma schema (`User`, `Event`, `Booking`, `BookingIdempotencyKey`, `SavedEvent`, `AuditLog`) + initial SQL migration + custom PostgreSQL `CHECK` constraints (`available_seats >= 0`, `available_seats <= total_seats`, `ticket_count >= 1`, price `>= 0`).
- Write deterministic dev seed script (`apps/api/prisma/seed.ts`) with realistic events across all 4 mandatory categories (`CONCERT`, `CONFERENCE`, `SPORTS`, `THEATRE`), including upcoming, sold-out, low-inventory, and past sample events.

### Phase 3: Backend Red-Green-Refactor TDD
Implement modules in strict dependency order, writing failing tests first for each unit/module:
1. **Shared domain primitives:** `Money` (integer cents math), `EventLifecycle` (`UPCOMING` | `STARTED` | `COMPLETED` | `CANCELLED`), `Category` normalization.
2. **Core cross-cutting infrastructure:** `PrismaService`, `ClockService`, `CorrelationIdMiddleware`, `GlobalExceptionFilter`, `AuditService`, `HealthModule`.
3. **Auth & Users:** Register (`Argon2id`), Login, JWT Strategy, `JwtAuthGuard`, `RolesGuard`, `/api/auth/me`.
4. **Events & Inventory:** Create/Update/Delete (Admin, unique code guard, safe delete guard), Upcoming List, Search/Filter (name, venue, category, date range, price range, sorting, pagination), Atomic `add-seats`.
5. **Bookings, Concurrency & Idempotency:** Row-locked `book` transaction, `BookingIdempotencyKey` handling, price snapshot storage, `GET /api/bookings/me`, owner-only `cancel` before start time with atomic seat restoration.
6. **Tickets, Saved Events & Admin Analytics:** Verifiable digital ticket reference lookup + admin single-use check-in, `SavedEvent` bookmarks, Admin analytics/bookings/audit-log/CSV export.

### Phase 4: Design System & React Frontend
- Establish editorial design system (`src/styles/index.css` Tailwind v4 `@theme` tokens, `src/components/ui/` primitives: `Button`, `Input`, `Select`, `Badge`, `Card`, `Dialog`, `Toast`, `Pagination`, `Skeleton`, `EmptyState`, `ErrorState`).
- Implement customer flows:
  1. Editorial Landing Page (`/`): Hero, quick search bar, curated categories, featured upcoming events.
  2. Event Discovery & Search (`/events`): Full filter drawer/bar (name/query, venue, category, date range, price range, availability toggle, sort), URL-synced params, pagination.
  3. Event Details & Multi-Step Booking (`/events/:id`): Live availability, seat indicator, disabled states for sold-out / started / cancelled, quantity selector, review summary (explicitly labeled no real payment collected), idempotency key per checkout attempt, confirmation view.
  4. Auth (`/login`, `/register`): React Hook Form + Zod validation, accessible errors.
  5. My Bookings (`/bookings`) & Saved Events (`/saved`) & Profile (`/profile`): Real booking history, preserved price display, permitted cancellation with confirmation dialog, digital ticket modal/page (`/tickets/:reference`) with verifiable QR code.
  6. 404 Not Found (`*`).
- Implement separate Admin Console (`/admin/*`):
  1. Overview Dashboard (real DB metrics: revenue, sold seats, remaining capacity, booking status distribution, category charts).
  2. Event Management (Create, Edit, Delete with booking-protection feedback, Add Seats modal).
  3. Bookings Overview + CSV Export + Audit Timeline.

### Phase 5 & 6: Full-Stack Integration, Concurrency Stress & Security Verification
- Run full Unit, Real PostgreSQL Integration, Real PostgreSQL Concurrency Stress Tests (including 100-vs-1 contention, concurrent double-cancel, concurrent idempotency retries), and Playwright E2E journeys.

### Phase 7: Independent Multi-Perspective Audits & Remediation
- Launch fresh independent subagent reviewers (Security/Concurrency/Backend/Frontend/QA) with zero prior implementation bias.
- Record all findings in `reports/INDEPENDENT_AI_AUDIT.md`, fix all critical/high (and justified medium) findings, and re-run affected test suites.

### Phase 8: Browser UI/UX QA & Screenshots
- Serve built frontend + real backend + real PostgreSQL.
- Inspect all screens in Playwright across Desktop (`1440x900`), Tablet (`768x1024`), and Mobile (`375x812`).
- Check console errors, network errors, broken images, horizontal overflow, keyboard navigation, and accessibility (`axe-core` if available + manual checks).
- Capture verified screenshots into `screenshots/`.

### Phase 9: Final Independent Evaluation & Delivery Artifacts
- Create `docs/AI_EVALUATION_GUIDE.md`, `reports/TEST_REPORT.md`, `reports/AI_EVALUATION_SCORECARD.md`, `reports/ENGINEERING_EVIDENCE_INDEX.md`, `docs/INTERVIEW_PREPARATION.md`, `docs/DEPLOYMENT.md`, `docs/FINAL_VERIFICATION.md`.
- Run independent final evaluation simulation (`reports/FINAL_AI_EVALUATION.md`).
- Complete `README.md` with `My AI Usage` & screenshots, export raw AI conversation histories to `prompts/`, and update `docs/PROGRESS.md` with exact Git commit status (holding Git commits until `>= 2026-12-14` per receipt-date rule).
