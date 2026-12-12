# Security Threat Model — SeatHarbor

Reference framework: **OWASP API Security Top 10 (2023)** + **STRIDE**.

---

## 1. Assets & Trust Boundaries
- **Protected Assets:** User credentials (`passwordHash`), JWT signing secret, booking ownership & financial totals, event seat inventory (`availableSeats`), admin capabilities, audit logs.
- **Trust Boundaries:**
  1. Untrusted browser/API client -> NestJS HTTP boundary.
  2. Authenticated `USER` -> `ADMIN` privilege boundary.
  3. Authenticated `USER` -> another user's `Booking` / `SavedEvent` / `Ticket` object boundary.
  4. Application service -> PostgreSQL database boundary.

---

## 2. Threat Analysis & Controls

| Threat / OWASP Category | Attack Vector | Mitigation Implemented | Verification |
|---|---|---|---|
| **API1:2023 Broken Object Level Authorization (BOLA)** | User A calls `POST /api/bookings/:id/cancel` or `GET /api/bookings/reference/:ref` for User B's booking. | Server derives `actor.id` exclusively from verified JWT `sub`; services verify `booking.userId === actor.id` (or `ADMIN` for admin read/check-in). UUID v4 IDs prevent sequential guessing. | Integration & adversarial tests (`User B` receives `403`). |
| **API2:2023 Broken Authentication** | Weak password hashes, JWT `alg: none` or algorithm confusion, missing `exp`, user enumeration on login. | Passwords hashed with **Argon2id** (`argon2id`, 64 MiB memory, 3 iterations). JWT verified with pinned `HS256`, `issuer`, `audience`, `exp` (`1h` default). Login failures always return generic `401 Invalid email or password`. | Unit + integration auth tests. |
| **API3:2023 Broken Object Property Level Authorization / Mass Assignment** | Attacker passes `"role": "ADMIN"` during `/api/auth/register` or `"unitPriceCents": 1` during `/api/events/:id/book`. | Global `ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true })`. Explicit DTOs omit `role` and price fields; user responses explicitly select safe columns (never `passwordHash`). | Integration mass-assignment tests (`400 Bad Request`). |
| **API4:2023 Unrestricted Resource Consumption** | Credential stuffing / Argon2id CPU DoS on `/login` & `/register`; massive `limit=100000` queries; huge `tickets` overflow. | `@nestjs/throttler` tiered rate limits (strict on auth, global baseline on API); hard `limit <= 50` cap on pagination; strict integer ceiling (`<= 500,000` capacity bound) + `Int32` safe bounds on tickets and booking totals. | Rate limit & boundary validation tests. |
| **API5:2023 Broken Function Level Authorization** | Authenticated `USER` hits `POST /api/events`, `PUT /api/events/:id`, `DELETE /api/events/:id`, `add-seats`, `/api/admin/*`. | `@Roles(Role.ADMIN)` + `RolesGuard` enforced server-side on every admin route; UI hiding is strictly secondary. | Supertest RBAC suite (`403 Forbidden`). |
| **API6:2023 Unrestricted Access to Sensitive Business Flows** | Inventory overselling via race condition; double refund/restoration via concurrent cancel; booking past events. | PostgreSQL `SELECT ... FOR UPDATE` row locks, `ReadCommitted` re-evaluation, DB `CHECK` constraints, UTC server clock check, `BookingIdempotencyKey` table. | Real PostgreSQL 100-vs-1 concurrency tests. |
| **API8:2023 Security Misconfiguration** | Missing security headers, permissive `*` CORS, stack trace leakage, Swagger left open in prod. | Security headers via `helmet` (CSP, `X-Frame-Options`, `nosniff`), strict origin CORS from env, centralized `GlobalExceptionFilter` hiding raw SQL/stack traces, Swagger disabled when `NODE_ENV=production` unless explicitly enabled. | Header & error-response assertions. |
| **CSV Formula Injection (Admin Export)** | Event or user name starting with `=`, `+`, `-`, `@`, `\n`, or leading whitespace before formula executes in Excel when admin opens exported CSV. | Prefix risky leading characters (`=`, `+`, `-`, `@`, `\t`, `\r`, `\n`, and `\s+[=+\-@]`) with `'`, and RFC-4180 quote escaping. | Unit test on CSV exporter. |
| **Secret & Log Leakage** | Logging passwords, Bearer tokens, or `.env` secrets to Git/logs/audit table. | Logger redacts `authorization`, `password`, `token`; audit logs explicitly exclude credential fields; `.env` gitignored and `.env.example` holds placeholders only. | Code & log audit. |

---

## 3. Accepted Trade-Offs & Limitations
1. **SPA Bearer Token Storage:** Storing the JWT in `localStorage` / `sessionStorage` enables clean SPA reloads without cookie CSRF setup, at the cost of XSS exposure if script injection existed. Mitigated by React automatic DOM escaping, zero `dangerouslySetInnerHTML`, strict CSP headers via Helmet, and short JWT TTL (`1h`). A future production hardening step would move tokens into `HttpOnly; Secure; SameSite=Lax` cookies with double-submit/origin CSRF verification.
2. **In-Memory Throttler Store:** Single-instance rate limiting uses NestJS in-memory storage; multi-instance horizontal scaling would require Redis storage (`@nest-lab/throttler-storage-redis`).
3. **Swagger Access:** Enabled in development/test for evaluation inspectability (`ENABLE_SWAGGER=true` / `NODE_ENV !== 'production'`), disabled by default in production.
