# MAS Q TRADING — Environment Setup & Startup Guide

**Document ID:** MQT-DOC-010  
**Version:** 1.0  

---

## 1. Prerequisites

- **Node.js:** `v22.x` LTS (verified on `v22.23.5`)
- **npm:** `v10.x`
- **Database:**
  - **Local / Preview Runtime:** Zero-setup SQLite (`file:./dev.db`) via Prisma ORM (foreign keys enforced).
  - **Staging / Production:** PostgreSQL `15+` or `16+` using `prisma/schema.postgresql.prisma` and `DATABASE_URL`.

---

## 2. Environment Variables (`.env.example`)

Never commit `.env` or production secrets to Git. Copy `.env.example` to `.env` for local overrides:

| Variable | Required | Default / Example | Description |
|---|---|---|---|
| `NODE_ENV` | Yes | `development` | `development` \| `staging` \| `production` |
| `PORT` | Yes | `3000` | HTTP server port |
| `DATABASE_URL` | Yes | `file:./dev.db` | Prisma connection string (`postgresql://...` in prod) |
| `AUTH_TOKEN_SECRET` | Prod Yes | Ephemeral random in dev | HMAC/JWT signing secret (min 32 chars) |
| `STORAGE_DRIVER` | Yes | `local` | `local` \| `s3` |
| `LOCAL_STORAGE_DIR` | If `local` | `./storage/private` | Private non-public upload directory |
| `S3_BUCKET` / `S3_REGION` / `S3_ENDPOINT` | If `s3` | — | S3-compatible object storage configuration |
| `FCM_PROJECT_ID` | Optional | — | Firebase Cloud Messaging push project ID |
| `ADMIN_BOOTSTRAP_EMAIL` | Optional | `admin@masqtrading.local` | Initial Super Admin seed email |
| `ADMIN_BOOTSTRAP_PASSWORD` | Optional | — | Set in Secrets before production seeding |

---

## 3. Exact Installation, Migration & Startup Commands

```bash
# 1. Install all dependencies
npm install

# 2. Generate Prisma Client
npm run db:generate

# 3. Apply database migrations
npm run db:migrate

# 4. Seed initial roles, permissions, settings, brands, models, and default T&C
npm run db:seed

# 5. Run unit & database validation tests
npm test

# 6. Type-check and build production bundle
npm run lint
npm run build

# 7. Start unified API + Admin + Mobile server on port 3000
npm run dev
```

### Accessing the Interfaces (Local / Preview)
- **Portal Selector / Landing:** `http://localhost:3000/`
- **Admin Web Dashboard:** `http://localhost:3000/admin`
- **Employee Mobile App (PWA):** `http://localhost:3000/mobile`
- **Swagger / OpenAPI Docs:** `http://localhost:3000/api/docs`
- **Health Check:** `http://localhost:3000/api/health`
