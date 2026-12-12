# Technical Research & Technology Evaluation

**Product:** SeatHarbor — Event Ticket Booking System  
**Date:** 2026-12-12  
**Environment:** Windows 11, Node.js `v24.15.0`, npm `11.12.1`, Git `2.53.0.windows.2`

---

## 1. Backend Framework & Runtime (NestJS + TypeScript + Node 24)
- **Findings:** NestJS (11.x LTS / 12.x current) provides modular dependency injection, strict DTO transformation/validation (`class-validator` + `class-transformer` via `ValidationPipe`), built-in security header support (`app.useSecurityHeaders()` or `helmet`), rate limiting (`@nestjs/throttler`), and first-class OpenAPI generation (`@nestjs/swagger`).
- **Decision:** Use NestJS with `@nestjs/platform-express`, strict `ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true })`, global exception normalization, request correlation IDs, and Swagger/OpenAPI restricted to non-production (or explicitly documented toggle via env flag) to avoid unnecessary attack surface exposure in production.
- **Alternative Considered:** Plain Express/Fastify. Rejected because the Master Architecture prefers NestJS's structured DI, module boundaries, guards, pipes, and OpenAPI ergonomics.

## 2. PostgreSQL Transactions, Isolation Levels & Prisma 7
- **Findings:**
  - Prisma 7 adopts a TypeScript-native client (`prisma-client`), explicit `prisma.config.ts`, and driver adapters (`@prisma/adapter-pg` + `pg.Pool`) that manage connection acquisition cleanly in Node 24.
  - Prisma's typed query methods (`findUnique`, `update`) do not natively append `FOR UPDATE`, so pessimistic row-level locking uses parameterized `tx.$queryRaw` inside `prisma.$transaction(async (tx) => { ... })`.
  - Under PostgreSQL default `ReadCommitted` + `SELECT ... FOR UPDATE`, concurrent transactions locking the same `events` row queue safely at the database lock manager; once the first transaction commits, queued waiters re-read the **latest committed row state** rather than stale snapshots or throwing spurious `40001` serialization errors on unrelated rows.
  - Under `RepeatableRead` or `Serializable` without row locks, high contention (e.g., 100 simultaneous requests for 1 ticket) triggers serialization aborts (`40001`) requiring application-level retry loops.
- **Decision:** Combine **`ReadCommitted` + explicit `SELECT ... FOR UPDATE` row locks + PostgreSQL `CHECK (available_seats >= 0)` and `CHECK (total_seats >= available_seats)` constraints**.
- **Guarantees & Limitations:** Provides strict single-instance/single-primary PostgreSQL atomicity and zero overselling. Across multi-region distributed read replicas, writes must still route to the primary writer node.

## 3. Password Storage & JWT Security (OWASP API Security Top 10 2023)
- **Findings:**
  - **API1:2023 Broken Object Level Authorization (BOLA):** Validating a JWT only proves authentication, never resource ownership. Every booking cancellation, ticket lookup, or user-owned action must enforce `record.userId === currentUser.id` server-side, and use non-sequential UUIDs (`uuidv4`).
  - **API2:2023 Broken Authentication:** Passwords must be hashed with **Argon2id** (`argon2.argon2id`, memory cost >= 64 MiB, time cost >= 3, parallelism 1). JWTs must pin allowed algorithms (`HS256`), verify `exp`/`iss`/`aud`, omit sensitive PII, and never trust `role` from request bodies (mass assignment protection).
  - **API4:2023 Unrestricted Resource Consumption:** Because Argon2id is intentionally CPU/memory-intensive, auth endpoints (`/api/auth/login`, `/api/auth/register`) require strict throttling via `@nestjs/throttler`, and list/search endpoints must enforce hard pagination caps (`limit <= 50`).
- **Decision:** Argon2id hashing, short-to-moderate lived JWT access tokens (`1h` default configurable via env, signed with high-entropy secret >= 32 chars), strict `RolesGuard` + `JwtAuthGuard`, `forbidNonWhitelisted: true`, and rate limiting. Refresh tokens are omitted in favor of clean stateless short-lived bearer JWTs unless session revocation becomes required (documented in `SECURITY_THREAT_MODEL.md`).

## 4. Monetary Representation & Price Snapshot Integrity
- **Findings:** JavaScript IEEE-754 floating-point numbers (`Number`) lose precision on decimal currency math (e.g., `19.99 * 3 = 59.97000000000001`).
- **Decision:** Store all prices in PostgreSQL as integer minor units (`ticket_price_cents INTEGER`, `unit_price_cents INTEGER`, `total_price_cents INTEGER`) alongside explicit `currency VARCHAR(3) DEFAULT 'USD'`, with `CHECK (... >= 0)`. Parse decimal inputs using exact string-to-minor-units integer arithmetic (`parseMajorPriceToCents`), calculate `totalPriceCents = unitPriceCents * tickets` with integer math, and snapshot both `unitPriceCents` and `totalPriceCents` onto `bookings` at creation time.

## 5. Frontend Architecture, Design System & WCAG 2.2 AA
- **Findings:**
  - **React + Vite + TypeScript + Tailwind CSS v4** (`@tailwindcss/vite` + CSS-first `@theme` tokens) provides fast builds and crisp custom design tokens without config clutter.
  - **TanStack Query v5** handles server-state caching, loading/error states, and post-booking/cancellation query invalidation so availability stays synchronized with PostgreSQL.
  - **React Hook Form + Zod** validates inputs cleanly with accessible inline errors (`aria-invalid`, `aria-describedby`).
  - **WCAG 2.2 AA** for SPAs requires semantic landmarks (`<header>`, `<nav>`, `<main>`, `<footer>`), focus management on route transitions and modal dialogs (`Escape` close + focus trap + return focus), `>= 24x24px` interactive targets (2.5.8), unobscured focus indicators (2.4.11), contrast `>= 4.5:1`, and `@media (prefers-reduced-motion: reduce)` support (2.3.3).
- **Design Pattern Research (Event Commerce & Apple Editorial Aesthetic):**
  - Studied editorial discovery patterns (clean typographic hierarchy, crisp photography with aspect-ratio containment, uncluttered event cards showing date, venue, category pill, price, and live seat status, linear multi-step checkout summary without dark patterns, and focused ticket/pass layouts with tabular numerals).
  - Original product brand selected: **SeatHarbor** (verified no major conflicting ticketing brand; `TicketHarbor` exists so avoided).

## 6. Testing Strategy & Genuine PostgreSQL Without Docker Installed
- **Findings:**
  - **Vitest + `unplugin-swc`** integrates cleanly with NestJS DI and TypeScript ESM/Node 24 without slow ts-jest compilation overhead, while `supertest` exercises full HTTP pipelines (`ValidationPipe`, Guards, ExceptionFilters, RateLimiter).
  - **Playwright** drives real Chromium/Chrome E2E tests across mobile, tablet, and desktop viewports and captures verified screenshots.
  - **Local PostgreSQL Environmental Finding:** Neither `docker` nor system `psql` is installed on the current Windows host (`C:\Program Files\Docker` is empty; port `5432` is closed).
  - **Decision:** Ship production-ready `docker-compose.yml` (`postgres:17-alpine`) + Dockerfiles for containerized deployments, AND use `embedded-postgres` (`@embedded-postgres/windows-x64`) as a local runner/test harness fallback whenever `DATABASE_URL` / `TEST_DATABASE_URL` is not already pointing to an external PostgreSQL server. Because `embedded-postgres` launches genuine unmodified PostgreSQL binaries (`initdb` + `postgres.exe`) writing to disk and listening over TCP, every migration, constraint, row lock, and 100-concurrent-request test executes against real PostgreSQL—never in-memory simulation.

## 7. Free Deployment Platforms & Verified Limitations (2026)
- **Vercel (Hobby):** Free static/SPA CDN hosting (`apps/web`), 100 GB/month bandwidth, non-commercial personal use only.
- **Render (Free Web Service):** Free Node/Docker hosting (`apps/api`), capped at 512 MB RAM / 0.1 CPU, spins down after 15 minutes idle (50–60s cold start), 750 hours/month workspace limit. Render's free internal Postgres expires after 30 days — unsuitable for persistent hosting.
- **Neon / Supabase (Free PostgreSQL):**
  - Neon free tier: 1 GB per project, scales compute to zero after 5 min idle, persists indefinitely.
  - Supabase free tier: 500 MB DB, pauses after 1 week of inactivity.
- **Combined Assessment:** Free hosting suffers double cold-starts (Render + Neon) and requires user cloud accounts. Therefore, the repository targets complete local reproducibility (Docker Compose + local PG runner) plus verified deployment documentation for Render + Neon + Vercel without inventing unverified live URLs.
