# ADR-0006: Optional Features Evaluation & Scope Triage

- **Status:** Accepted
- **Date:** 2026-12-12

## Context
Part 7 lists 10 optional enhancements. Scope control rules dictate prioritizing mandatory compliance, concurrency/security correctness, and UX quality over feature sprawl.

## Evaluation Matrix

| Feature | User Value | Complexity | Security / Risk | Decision | Rationale |
|---|---|---|---|---|---|
| **Saved Events (Bookmarks)** | High | Low | Low (owner-scoped JWT) | **Implemented** | Strengthens customer discovery UX with minimal schema (`SavedEvent`). |
| **Inventory Analytics & Revenue** | High | Low | High if leaked -> strict `ADMIN` guard | **Implemented** | Drives real DB-backed Admin dashboard charts & capacity metrics. |
| **Audit Timeline** | High | Low | High -> append-only, excludes secrets | **Implemented** | Core Part 4.5 differentiator for admin & booking actions. |
| **Admin CSV Export** | Medium | Low | Medium (CSV formula injection) -> sanitized | **Implemented** | Valuable operational admin tool with dedicated unit test for formula escaping. |
| **Operational Observability** | High | Low | Low (redacted logs) | **Implemented** | Correlation IDs, structured logs, `/api/health` DB readiness check. |
| **Digital Ticket & Reference Lookup** | High | Low | High (BOLA) -> owner/admin only | **Implemented** | Supports Part 5.3 digital ticket + verifiable QR reference & optional single-use admin check-in. |
| **Rule-Based Event Recommendations** | Medium | Low | Low | **Implemented** | Transparent category/history matching using existing DB data without external AI APIs. |
| **Email Notifications** | Medium | Medium | Medium | **Local Dev Abstraction** | Structured `[LOCAL_NOTIFICATION]` logging in `BookingsService` on confirmation/cancellation (explicitly labeled non-SMTP). |
| **Search Optimization (PG Indexes + `ILIKE`)** | High | Low | Low | **Implemented** | Indexed PostgreSQL queries without introducing external search engines. |
| **Temporary Reservation Holds (Timers)** | Low-Medium | High (cron cleanup, race edge cases) | Medium | **Excluded** | Risk of half-baked reservation timer; direct atomic booking with clear live availability is simpler and safer. |
| **PWA Support** | Low | Medium (stale cache risk on inventory!) | High risk of stale seats/tickets | **Excluded** | Part 13 explicitly warns against caching that risks stale inventory. |
| **OpenTelemetry External Collector** | Low | Medium (requires infra) | Low | **Excluded** | Correlation IDs + structured logs + `/api/health` suffice within zero-infra scope. |
