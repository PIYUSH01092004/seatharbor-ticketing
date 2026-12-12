# ADR-0004: Public Event Catalog Reads vs. Protected Mutations and User Data

- **Status:** Accepted
- **Date:** 2026-12-12

## Context
The assessment PDF groups `GET /api/events` and `GET /api/events/search` under `Events (Protected)` while also stating "secure certain API endpoints" and requiring a public frontend landing/discovery experience before login/registration.

## Decision
Make read-only catalog queries (`GET /api/events`, `GET /api/events/search`, `GET /api/events/:id`) publicly accessible returning strictly public event fields (never user, booking, or admin records), while enforcing strict JWT authentication (`JwtAuthGuard`) + RBAC/ownership checks on **all** mutations (`POST/PUT/DELETE /api/events`, `POST /api/events/:id/add-seats`, `POST /api/events/:id/book`, `POST /api/bookings/:id/cancel`), user endpoints (`GET /api/bookings/me`, `/api/auth/me`, `/api/saved-events/*`, `/api/bookings/reference/:ref`), and admin endpoints (`/api/admin/*`).

## Alternatives Considered
Requiring a JWT on `GET /api/events` and `GET /api/events/search`, which would force either an empty homepage prior to login or hardcoded frontend mock data (explicitly forbidden).

## Consequences
- Unauthenticated visitors see genuine PostgreSQL upcoming events on the Landing Page and Event Discovery views.
- Zero sensitive or user-specific data is exposed without authentication.
