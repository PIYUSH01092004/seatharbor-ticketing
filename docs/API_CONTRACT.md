# REST API Contract — SeatHarbor

Base prefix: `/api`  
Content-Type: `application/json`  
Timestamps: ISO 8601 UTC strings (e.g., `2026-12-20T18:30:00.000Z`)  
Monetary fields: Exposed as both exact major decimal numbers (`ticketPrice`: e.g. `49.99`, `totalPrice`: `99.98`) and integer minor units (`ticketPriceCents`: `4999`, `totalPriceCents`: `9998`, `currency`: `"USD"`) for clarity and zero floating-point ambiguity.

---

## 1. Standard Response & Error Envelopes

### Success Envelope
All endpoints return structured JSON directly or paginated collections `{ items, meta: { page, limit, total, totalPages } }` with HTTP `200`, `201`, or `204` (or `200` JSON confirmation for `DELETE` — returning `200` with deleted metadata `{ deleted: true, id }` or `204`; using `200` JSON with `{ message, id }` gives clear confirmation to both API callers and frontend).

### Standard Error Envelope
```json
{
  "statusCode": 409,
  "error": "Conflict",
  "code": "INSUFFICIENT_SEATS",
  "message": "Only 1 seat remains for this event.",
  "details": [],
  "requestId": "c8b2c2a0-4b2f-4c9a-9f5b-8d5c3b8e4f12",
  "timestamp": "2026-12-12T00:15:00.000Z",
  "path": "/api/events/abc/book"
}
```

---

## 2. Authentication Endpoints

### `POST /api/auth/register` (Public)
- **Body:** `{ "name": "Aarav Mehta", "email": "aarav@example.com", "password": "StrongPassword123!" }`
- **Validation:** `name` (2–100 chars), valid `email` (normalized lowercase), `password` (8–128 chars). Role cannot be passed (`forbidNonWhitelisted` rejects `role` -> `400`). Always assigns `USER`.
- **Responses:**
  - `201 Created`: `{ "accessToken": "...", "user": { "id", "name", "email", "role": "USER" } }`
  - `409 Conflict`: Email already registered (`EMAIL_ALREADY_EXISTS`).
  - `400 Bad Request`: Validation failure.

### `POST /api/auth/login` (Public, strictly rate-limited)
- **Body:** `{ "email": "aarav@example.com", "password": "StrongPassword123!" }`
- **Responses:**
  - `200 OK`: `{ "accessToken": "...", "user": { "id", "name", "email", "role" } }`
  - `401 Unauthorized`: Generic message `"Invalid email or password"` (prevents user enumeration).

### `GET /api/auth/me` (Bearer JWT)
- **Responses:** `200 OK`: `{ "id", "name", "email", "role", "createdAt" }`.

---

## 3. Event Endpoints

Supported categories (`EventCategory`): `CONCERT`, `CONFERENCE`, `SPORTS`, `THEATRE`.  
Inputs accept case-insensitive singular or plural forms (`concert`/`concerts`, `conference`/`conferences`, `sports`, `theatre`/`theater`) and normalize to canonical enum values.

### `GET /api/events` (Public catalog read — returns upcoming non-cancelled events)
- **Query Params (optional):** `page` (default `1`), `limit` (default `12`, max `50`), `sortBy` (`startsAt` | `price` | `availability` | `createdAt`), `sortOrder` (`asc` | `desc`).
- **Behavior:** Returns events where `startsAt > UTC now` and `status = 'PUBLISHED'`.
- **Response `200 OK`:** `{ items: EventDto[], meta: { page, limit, total, totalPages } }`.

### `GET /api/events/search` (Public catalog search)
- **Query Params (all optional):**
  - `q` or `name` (case-insensitive substring match against `name` — `q` also matches `venue`/`code`/`description` while `name` matches `name`)
  - `venue` (case-insensitive partial match)
  - `category` (`concert`/`concerts`, `conference`/`conferences`, `sports`, `theatre`/`theater`)
  - `startDate` / `dateFrom` (ISO date/datetime UTC lower bound)
  - `endDate` / `dateTo` (ISO date/datetime UTC upper bound)
  - `minPrice` (decimal major units >= 0)
  - `maxPrice` (decimal major units >= 0)
  - `includePast` (`true` | `false`, default `false` — allows discovery/testing of past events where booking is disabled)
  - `onlyAvailable` (`true` | `false`, default `false`)
  - `page`, `limit`, `sortBy`, `sortOrder`
- **Response `200 OK`:** `{ items: EventDto[], meta: { page, limit, total, totalPages } }`.

### `GET /api/events/:id` (Public catalog read)
- **Response `200 OK`:** Full `EventDto` with computed `lifecycleState` (`UPCOMING` | `STARTED` | `COMPLETED` | `CANCELLED`), `isSoldOut`, `isBookable`.
- **Response `404 Not Found`:** If UUID doesn't exist (invalid UUID format -> `400`).

### `POST /api/events` (Protected: Bearer JWT + `ADMIN`)
- **Body:**
  ```json
  {
    "eventCode": "CONF-2026-BLR",
    "name": "Systems Architecture Summit",
    "description": "Two-day engineering conference on distributed systems.",
    "venue": "Bengaluru International Exhibition Centre",
    "organizer": "SeatHarbor Live",
    "category": "conferences",
    "startsAt": "2026-12-28T09:30:00.000Z",
    "ticketPrice": 149.50,
    "availableSeats": 250,
    "imageUrl": "https://..."
  }
  ```
- **Responses:**
  - `201 Created`: Created `EventDto`.
  - `409 Conflict`: Duplicate `eventCode` (`DUPLICATE_EVENT_CODE`).
  - `401 Unauthorized` / `403 Forbidden`.

### `PUT /api/events/:id` (Protected: Bearer JWT + `ADMIN`)
- **Body:** Updatable fields (`eventCode`, `name`, `description`, `venue`, `organizer`, `category`, `startsAt`, `ticketPrice`, `status`, `imageUrl`). Adding seats goes exclusively through `POST /api/events/:id/add-seats` so capacity increments are atomically row-locked and audited (`forbidNonWhitelisted` rejects seat fields on `PUT`).
- **Responses:** `200 OK`, `400 Bad Request`, `404 Not Found`, `409 Conflict` (`DUPLICATE_EVENT_CODE`).

### `DELETE /api/events/:id` (Protected: Bearer JWT + `ADMIN`)
- **Behavior:** Deletes event if it has zero bookings; returns `409 Conflict` (`EVENT_HAS_BOOKINGS`) if bookings exist so financial records are never orphaned/cascade-deleted.
- **Responses:** `200 OK` `{ "deleted": true, "id": "..." }`, `404`, `409`.

---

## 4. Booking & Inventory Endpoints

### `POST /api/events/:id/book` (Protected: Bearer JWT)
- **Optional Header:** `Idempotency-Key` (string, max 128 chars)
- **Body:** `{ "tickets": 2 }`
- **Validation:** `tickets` must be a strict whole integer `>= 1` (`@IsInt()`, `@Min(1)`). Rejects floats (`1.5`), `0`, negatives, non-numbers with `400`.
- **Business Guards (inside locked transaction):**
  - Event exists (`404`) and `status === 'PUBLISHED'` (`409` if cancelled).
  - `event.startsAt > clock.now()` (`409` `EVENT_ALREADY_STARTED`).
  - `event.availableSeats >= tickets` (`409` `INSUFFICIENT_SEATS`).
- **Responses:**
  - `201 Created`: Persisted `BookingDto` including `bookingReference`, `ticketCount`, `unitPrice`, `unitPriceCents`, `totalPrice`, `totalPriceCents`, `currency`, `status: "CONFIRMED"`, `bookedAt`, `event`.
  - `200 OK` (or `201`) on idempotent replay with identical key + identical payload.
  - `409 Conflict` on idempotency key reuse with different payload (`IDEMPOTENCY_KEY_CONFLICT`).

### `POST /api/events/:id/add-seats` (Protected: Bearer JWT + `ADMIN`)
- **Body:** `{ "seats": 50 }`
- **Validation:** `seats` strict whole integer `>= 1`.
- **Behavior:** Row-locked atomic increment of both `availableSeats` and `totalSeats` + audit log.
- **Responses:** `200 OK` updated `EventDto`, `400`, `401`, `403`, `404`.

### `GET /api/bookings/me` (Protected: Bearer JWT)
- **Query Params (optional):** `status` (`CONFIRMED` | `CANCELLED`), `page`, `limit`.
- **Response `200 OK`:** Paginated list of caller's bookings, each containing `canCancel` boolean (computed via `status === 'CONFIRMED' && event.startsAt > now`), `bookingReference`, `unitPrice`, `totalPrice`, `ticketCount`, `bookedAt`, `cancelledAt`, and embedded `event` summary.

### `POST /api/bookings/:id/cancel` (Protected: Bearer JWT — Booking Owner Only)
- **Behavior:** Row-locked transaction:
  1. Verifies booking exists (`404`).
  2. Verifies `booking.userId === currentUser.id` (`403` `FORBIDDEN_BOOKING_ACCESS` — BOLA guard).
  3. Verifies `booking.status !== 'CANCELLED'` (`409` `BOOKING_ALREADY_CANCELLED`).
  4. Locks parent event row and verifies `event.startsAt > clock.now()` (`409` `EVENT_ALREADY_STARTED`).
  5. Marks booking `CANCELLED`, sets `cancelledAt`, restores `availableSeats += booking.ticketCount`, writes `AuditLog`.
- **Response `200 OK`:** Updated `BookingDto` with `status: "CANCELLED"`.

---

## 5. Additional High-Value Endpoints (Priority 4)
- `GET /api/bookings/reference/:reference` (Protected: owner or `ADMIN`) — Digital ticket lookup backing QR code verification.
- `POST /api/bookings/reference/:reference/check-in` (Protected: `ADMIN`) — Single-use server-enforced ticket validation (`checkedInAt`).
- `GET /api/saved-events` / `POST /api/saved-events/:eventId` / `DELETE /api/saved-events/:eventId` (Protected: Bearer JWT) — Persistent user event bookmarks.
- `GET /api/admin/analytics` (Protected: `ADMIN`) — Real DB metrics (revenue from confirmed bookings, seats sold vs remaining, booking status breakdown, category breakdown, upcoming vs past counts).
- `GET /api/admin/bookings` (Protected: `ADMIN`) — Filterable (`status`, `q`) and paginated booking overview across events.
- `GET /api/admin/audit-logs` (Protected: `ADMIN`) — Filterable (`action`, `entityType`, `q`) administrative & booking audit timeline.
- `GET /api/admin/export/bookings.csv` (Protected: `ADMIN`) — Authorized CSV export with CSV-injection neutralization.
- `GET /api/health` (Public) — Liveness + real PostgreSQL `SELECT 1` readiness probe.
