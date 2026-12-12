# GEMINI.md — Project Engineering Guide

## Project Purpose
**SeatHarbor** (Event Ticket Booking System) is a full-stack implementation of the Incubyte TDD Kata designed for high engineering rigor, concurrency safety, security, and maintainability.

## Mandatory Requirements Summary
- **Backend**: Node.js (`v24.15.0`), TypeScript, NestJS, Prisma ORM, PostgreSQL (persistent relational database — never in-memory/SQLite/mocks for production or concurrency proofs).
- **Auth**: `POST /api/auth/register`, `POST /api/auth/login` with Argon2id password hashing and JWT bearer auth.
- **Events**:
  - `POST /api/events` (Admin only)
  - `GET /api/events` (Upcoming events)
  - `GET /api/events/search` (name, venue, category, date range, price range)
  - `PUT /api/events/:id` (Admin only)
  - `DELETE /api/events/:id` (Admin only)
  - Categories must include `concerts`, `conferences`, `sports`, and `theatre`.
- **Bookings & Inventory**:
  - `POST /api/events/:id/book` (`{ "tickets": number }`)
  - `POST /api/events/:id/add-seats` (`{ "seats": number }`, Admin only)
  - `GET /api/bookings/me`
  - `POST /api/bookings/:id/cancel` (Owner only, before start time, atomic restoration, no double cancellation)
- **Business Rules**:
  - Unique event code across all events.
  - Whole-number tickets `>= 1` and `<= availableSeats`; invalid requests never mutate inventory.
  - Past events (`startsAt <= now()`) cannot be booked.
  - Booking record persists user, event, ticket count, snapshot unit price, total price, timestamp, status (`confirmed` | `cancelled`).
  - Existing bookings preserve their purchased unit/total price when event ticket price is later updated.
- **Frontend**: React, HTML5, CSS3, Tailwind CSS v4, TypeScript, Vite, React Router, TanStack Query, React Hook Form, Zod, Lucide icons. Responsive SPA with customer discovery/booking/tickets/profile flows and separate Admin management console.

## Architecture Summary
Modular monolith in `apps/api` + SPA in `apps/web` + shared contracts in `packages/shared`:
- `apps/api/src/modules/`: `auth`, `users`, `events`, `bookings`, `inventory`, `admin`, `audit`, `health`, `saved-events`, `tickets`, `prisma`.
- Concurrency control: PostgreSQL interactive transaction + `SELECT ... FOR UPDATE` row locking + `CHECK (available_seats >= 0)` + `BookingIdempotencyKey` unique constraint (`user_id`, `idempotency_key`).
- Monetary representation: integer minor units (`Int` cents) + explicit `currency` (`USD`).

## Development Conventions
- Strict TypeScript (`strict: true`), ESLint, Prettier.
- Domain logic kept cleanly separated from NestJS HTTP controllers and Prisma details where practical.
- True Red-Green-Refactor TDD: write failing tests before implementing business rules.
- Never silently weaken failing tests, fake outputs, or bypass real PostgreSQL in concurrency proofs.

## Testing & Verification Commands
- `npm run prisma:generate` — Generate Prisma 7 client in `apps/api/src/generated/prisma`
- `npm run format:check` — Verify Prettier formatting across workspace
- `npm run typecheck` — TypeScript strict compilation across `shared`, `api`, and `web`
- `npm run lint` — ESLint checks across workspace packages
- `npm run test:unit` — Unit tests (`@seatharbor/shared`, `@seatharbor/api`, `@seatharbor/web`)
- `npm run test:integration` — NestJS HTTP + real PostgreSQL (`embedded-postgres`) integration tests
- `npm run test:concurrency` — Concurrent PostgreSQL `SELECT ... FOR UPDATE` stress tests (`100 vs 1`, etc.)
- `npm run build` — Production build (`shared`, `api`, and Vite `web` bundle)
- `npm run test:e2e` — Playwright Chromium end-to-end tests & `@axe-core/playwright` accessibility checks

## Security Rules
- Argon2id password hashing (`argon2`), never plain-text passwords or logged secrets.
- JWT secret via environment variable (`JWT_SECRET`), signature + expiration validation, algorithm pinning (`HS256`).
- Strict RBAC (`USER` vs `ADMIN`) and object-level ownership enforcement (`booking.userId === currentUser.id`).
- Global DTO `ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true })`.
- Helmet security headers, strict CORS allowlist, `@nestjs/throttler` rate limiting, structured request correlation IDs, audit trail without PII/secret leakage.
- Never commit `.env` files, database connection strings (Neon/Render), or `JWT_SECRET`. Only `.env.example` with placeholder values may be committed.

## Git & AI Rules
- **DATE RULE**: Assessment received **10 December 2026, 7:53 PM** (per the Incubyte email). Submission deadline is **13 December 2026, 10:00 PM IST**. The first commit must be dated after the receipt date, so committing on 12 December 2026 is permitted. Use real system timestamps only. Never backdate, forward-date, or use `--date` / `GIT_AUTHOR_DATE` / `GIT_COMMITTER_DATE`. Do not wait until 14 December 2026; that would miss the deadline.
- Git was initialized after most of the implementation was written. Do not fabricate a Red-Green-Refactor history. Make honest, logical commits (shared contracts, auth, events, bookings, frontend, deployment, docs) and state this plainly in the README's "My AI Usage" section; the TDD process is evidenced by `prompts/` and `reports/`.
- Any genuinely new work from this point on (bug fixes, small features) should follow a real Red-Green-Refactor cycle with separate failing-test and passing-implementation commits.
- Every AI-assisted commit must end with two blank lines followed by the trailer: `Co-authored-by: Google Antigravity <noreply@antigravity.google>` *(using a non-GitHub-user email rather than `AI@users.noreply.github.com` so GitHub does not erroneously credit `@ai` / Andrey Sitnik as a contributor)*.
- Preserve raw AI chat history exports in `prompts/`, unedited. Redact only credentials, personal information, and local file paths. Include every session, including isolated subagent transcripts.
- Do not run `git push`; the user pushes from their own PowerShell session (the agent sandbox is offline).

## Current Milestones & Key Decisions
- Phases 0–9 and independent Part B + Part E reviews/remediations are complete (`reports/INDEPENDENT_AI_AUDIT.md`, `reports/FINAL_AI_EVALUATION.md`, `reports/TEST_REPORT.md`, `reports/ENGINEERING_EVIDENCE_INDEX.md`, `reports/AI_EVALUATION_SCORECARD.md`, `docs/FINAL_VERIFICATION.md`, `docs/INTERVIEW_PREPARATION.md`, `README.md`).
- Remaining delivery actions (due before **13 December 2026, 10:00 PM IST**): copy isolated subagent `.jsonl` transcripts into `prompts/` (see `prompts/README.md`), verify `.gitignore`, initialize Git on `main`, create logical commits with two blank lines + `Co-authored-by:` trailers, push to `https://github.com/PIYUSH01092004/seatharbor-ticketing`, confirm the repo is public, and submit the Google Form.
- Local database runs real PostgreSQL `17.12` via `@embedded-postgres/windows-x64`; `docker-compose.yml` targets `postgres:17-alpine` for containerized environments.
