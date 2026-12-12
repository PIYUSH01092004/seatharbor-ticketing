# Deployment Guide & Free-Tier Architecture Notes

## 1. Reproducible Local & Container Deployment (Primary Verified Setup)
SeatHarbor ships with complete containerization files:
- [docker-compose.yml](file:///C:/Users/Piyush%20Gupta/Desktop/incubyte%20project/docker-compose.yml) — Orchestrates `postgres:17-alpine`, `api` (NestJS), and `web` (Nginx serving built React SPA).
- [apps/api/Dockerfile](file:///C:/Users/Piyush%20Gupta/Desktop/incubyte%20project/apps/api/Dockerfile) — Multi-stage Node 24 production build running `prisma migrate deploy`.
- [apps/web/Dockerfile](file:///C:/Users/Piyush%20Gupta/Desktop/incubyte%20project/apps/web/Dockerfile) & [nginx.conf](file:///C:/Users/Piyush%20Gupta/Desktop/incubyte%20project/apps/web/nginx.conf) — Static SPA bundle with client-side router fallback.

*(Note: Docker Engine is not installed on the original Windows build host, so `docker compose up` could not be executed locally; local PostgreSQL verification used genuine PostgreSQL 17.12 binaries via `scripts/pg-helper.mjs`.)*

---

## 2. Zero-Cost Cloud Deployment Option & Verified Limitations
If deploying publicly without paid subscriptions, the recommended free-tier split is:
1. **Frontend (`apps/web`) -> Vercel Hobby (Free):**
   - Set Root Directory to `apps/web`, Build Command `npm run build --workspace=@seatharbor/shared && npm run build --workspace=@seatharbor/web`, Output `dist`, and `VITE_API_URL=https://<api-host>/api`.
   - **Limitations:** Non-commercial personal usage only; 100 GB/month bandwidth fair-use cap.
2. **PostgreSQL Database -> Neon Free Tier:**
   - Run `prisma migrate deploy` against Neon's pooled/direct Postgres URL.
   - **Limitations:** 1 GB storage per project; scales compute to zero after 5 minutes of inactivity (causing brief wake-up latency). Avoid Render's free internal PostgreSQL because free instances expire after 30 days.
3. **Backend (`apps/api`) -> Render Free Web Service:**
   - Deploy via `apps/api/Dockerfile` (Docker Command left **blank**; `apps/api/dist/start.js` executes `prisma migrate deploy` natively before booting NestJS) with `NODE_ENV=production`, `DATABASE_URL`, strong random `JWT_SECRET` (>= 32 chars), `CORS_ORIGIN=https://<vercel-or-render-web-domain>`, `TRUST_PROXY=true`, and `ENABLE_SWAGGER=false`.
   - **Limitations:** 512 MB RAM / 0.1 CPU cap; spins down after 15 minutes of inactivity causing 50–60s cold starts on first request; 750 workspace hours/month; no interactive Shell or Pre-Deploy Command on Free tier (run optional one-off seed locally against external Neon `DATABASE_URL` if desired); ephemeral disk (never store database files locally in cloud).

**Status:** No live cloud deployment URL is active or claimed in this repository because external cloud credentials are not provisioned.
