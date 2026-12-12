# ADR-0001: Modular Monolith with NestJS, Prisma ORM, and PostgreSQL

- **Status:** Accepted
- **Date:** 2026-12-12

## Context
The Incubyte assessment requires a NestJS + TypeScript REST API backed by a persistent database (PostgreSQL chosen) with ACID transactions across event inventory, booking records, idempotency keys, and audit logs.

## Decision
Use an npm-workspaces monorepo (`apps/api`, `apps/web`, `packages/shared`) with `apps/api` structured as a **NestJS modular monolith** backed by **Prisma 7 (`@prisma/adapter-pg`) + PostgreSQL 17**.

## Alternatives Considered
1. **Microservices (Auth, Events, Bookings, Inventory):** Unnecessary network hops, distributed saga/2PC complexity, and degraded consistency for a single-assessment codebase.
2. **Express without modular DI:** Lower structural enforcement for guards, DTO validation, OpenAPI, and clean module boundaries.

## Consequences
- Single ACID database transaction spans inventory lock, booking insert, idempotency key persistence, and audit log entry.
- Module boundaries (`auth`, `users`, `events`, `bookings`, `saved-events`, `admin`, `audit`, `health`, `prisma`) remain strictly separated via services/DTOs.
