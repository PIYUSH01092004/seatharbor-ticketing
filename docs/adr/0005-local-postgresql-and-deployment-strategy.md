# ADR-0005: Genuine Local PostgreSQL Runner & Deployment Strategy

- **Status:** Accepted
- **Date:** 2026-12-12

## Context
Phase 0 environment verification confirmed `docker`, `docker compose`, and system `psql` are not installed on this Windows host, yet the assessment and Master Prompt strictly prohibit in-memory databases (`pg-mem`, SQLite) or mocked transactions for database/concurrency proofs.

## Decision
1. Ship a complete reproducible `docker-compose.yml` (`postgres:17-alpine`, `api`, `web`) + `Dockerfile`s for containerized execution.
2. Integrate `embedded-postgres` (`@embedded-postgres/windows-x64`) as a local dev/test PostgreSQL process runner whenever an external `DATABASE_URL` / `TEST_DATABASE_URL` is not already reachable.
3. Document zero-cost cloud deployment (Vercel Hobby + Render Free + Neon Free) with explicit cold-start and non-commercial limitations rather than fabricating an unverified deployment URL.

## Consequences
- All Prisma migrations, SQL `CHECK` constraints, `SELECT ... FOR UPDATE` row locks, and 100-concurrent-booking tests execute locally against real unmodified PostgreSQL server binaries (`postgres.exe`) writing to disk.
- Docker Compose configuration is validated structurally and documented; live `docker compose up` remains noted as unexecuted on this host due to Docker Engine absence.
