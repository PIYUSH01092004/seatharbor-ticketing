# Domain Model & Database Schema Specification

## 1. Entity-Relationship Diagram

```mermaid
erDiagram
    USERS ||--o{ BOOKINGS : places
    USERS ||--o{ BOOKING_IDEMPOTENCY_KEYS : owns
    USERS ||--o{ SAVED_EVENTS : bookmarks
    USERS ||--o{ AUDIT_LOGS : triggers
    EVENTS ||--o{ BOOKINGS : receives
    EVENTS ||--o{ SAVED_EVENTS : bookmarked_by
    EVENTS ||--o{ BOOKING_IDEMPOTENCY_KEYS : targets
    BOOKINGS ||--o| BOOKING_IDEMPOTENCY_KEYS : created_from

    USERS {
        uuid id PK
        string email UK
        string name
        string password_hash
        enum role "USER | ADMIN"
        timestamptz created_at
        timestamptz updated_at
    }

    EVENTS {
        uuid id PK
        string event_code UK
        string name
        text description
        string venue
        string organizer
        enum category "CONCERT | CONFERENCE | SPORTS | THEATRE"
        string image_url
        timestamptz starts_at
        integer ticket_price_cents "CHECK >= 0"
        string currency "USD"
        integer total_seats "CHECK >= 0"
        integer available_seats "CHECK >= 0 AND <= total_seats"
        enum status "PUBLISHED | CANCELLED"
        timestamptz created_at
        timestamptz updated_at
    }

    BOOKINGS {
        uuid id PK
        string booking_reference UK
        uuid user_id FK "RESTRICT"
        uuid event_id FK "RESTRICT"
        integer ticket_count "CHECK >= 1"
        integer unit_price_cents "CHECK >= 0"
        integer total_price_cents "CHECK >= 0"
        string currency "USD"
        enum status "CONFIRMED | CANCELLED"
        timestamptz booked_at
        timestamptz cancelled_at
        timestamptz checked_in_at
        uuid checked_in_by FK
    }

    BOOKING_IDEMPOTENCY_KEYS {
        uuid id PK
        uuid user_id FK "CASCADE"
        uuid event_id FK "CASCADE"
        string key
        string request_hash
        uuid booking_id FK "UNIQUE"
        integer response_status
        jsonb response_body
        timestamptz expires_at
        timestamptz created_at
    }

    SAVED_EVENTS {
        uuid user_id FK "PK, CASCADE"
        uuid event_id FK "PK, CASCADE"
        timestamptz created_at
    }

    AUDIT_LOGS {
        uuid id PK
        uuid actor_id FK "SET NULL"
        string actor_role
        string action
        string entity_type
        string entity_id
        string request_id
        jsonb before_state
        jsonb after_state
        timestamptz created_at
    }
```

---

## 2. Core Invariants & Database Constraints

1. **Unique Event Code:** `events.event_code` has a case-normalized unique constraint (stored uppercase/trimmed, plus case-insensitive index/validation) so `"CONF-2026"` and `"conf-2026"` cannot collide.
2. **Inventory Bounds:**
   - `available_seats >= 0` (DB `CHECK`)
   - `total_seats >= 0` (DB `CHECK`)
   - `available_seats <= total_seats` (DB `CHECK`)
   - Ensures cancellations cannot push `available_seats` past `total_seats`, and concurrent bookings cannot push `available_seats` below `0`.
3. **Monetary Integrity:**
   - `ticket_price_cents >= 0`, `unit_price_cents >= 0`, `total_price_cents >= 0` (DB `CHECK`).
   - `Booking.total_price_cents = Booking.unit_price_cents * Booking.ticket_count` computed with exact integer arithmetic at booking creation and persisted immutably.
   - Updating `Event.ticket_price_cents` never touches existing `Booking` rows.
4. **Booking Quantity:** `bookings.ticket_count >= 1` (DB `CHECK`).
5. **Orphan & Financial History Protection:**
   - `bookings.user_id` and `bookings.event_id` use `ON DELETE RESTRICT`.
   - Admin `DELETE /api/events/:id` succeeds cleanly for events with zero bookings; if an event already has bookings (confirmed or cancelled), deletion is rejected with `409 Conflict` (`EVENT_HAS_BOOKINGS`) instructing the admin to cancel the event instead (preserving financial/audit history).
6. **Idempotency Uniqueness:** `UNIQUE(user_id, key)` on `booking_idempotency_keys` ensures two concurrent retries by the same user with the same key cannot both create bookings.

---

## 3. Lifecycle State Machines

### Event Lifecycle (Derived + Persisted)
- **Persisted status:** `PUBLISHED` | `CANCELLED`
- **Derived operational phase (computed server-side from UTC `now`):**
  - If `status === 'CANCELLED'` -> `CANCELLED`
  - Else if `starts_at > now` -> `UPCOMING` (`SOLD_OUT` sub-badge when `available_seats === 0`)
  - Else if `starts_at <= now` and within default event window (`starts_at + 4 hours > now`) -> `STARTED`
  - Else -> `COMPLETED`
- **Transition Rules:**
  - Booking permitted **only** when derived state is `UPCOMING`, persisted status is `PUBLISHED`, and `available_seats >= tickets`.
  - Owner cancellation permitted **only** when `booking.status === 'CONFIRMED'`, `booking.checked_in_at === null`, and `now < event.starts_at`. If an administrator marks an event `CANCELLED` prior to start time, existing bookings remain clearly flagged and cancellable by their owner without fabricating external payment gateway refunds.

### Booking Lifecycle
```mermaid
stateDiagram-v2
    [*] --> CONFIRMED: POST /api/events/:id/book (valid seats, future UTC startsAt)
    CONFIRMED --> CANCELLED: POST /api/bookings/:id/cancel (owner only, UTC now < startsAt)
    CANCELLED --> CANCELLED: Reject 409 Conflict (no double inventory restore)
```

---

## 4. Indexing Strategy (Query-Driven)
- `events(event_code)` — Unique index (lookup & duplicate guard).
- `events(starts_at, status)` — Upcoming catalog queries (`GET /api/events`).
- `events(category, starts_at)` — Category filter queries.
- `events(ticket_price_cents)` — Price range filter queries.
- `bookings(user_id, booked_at DESC)` — `GET /api/bookings/me`.
- `bookings(event_id, status)` — Event booking counts & admin revenue aggregations.
- `bookings(booking_reference)` — Unique index for digital ticket verification.
- `booking_idempotency_keys(user_id, key)` — Unique index for idempotent booking lookup.
- `booking_idempotency_keys(expires_at)` — Cleanup index for expired keys.
- `audit_logs(entity_type, entity_id, created_at DESC)` & `audit_logs(created_at DESC)` — Admin audit timeline.
