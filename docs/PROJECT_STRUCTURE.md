# MAS Q TRADING — Project Directory Structure

**Document ID:** MQT-DOC-011  
**Version:** 1.0  

---

## 1. Repository Layout

```text
mas-q-trading/
├── apps/
│   ├── api/                          # Backend Core (NestJS-style modular architecture)
│   │   └── src/
│   │       ├── common/               # Config, logger, error filter, guards, request context
│   │       ├── prisma/               # PrismaService singleton & transaction helpers
│   │       ├── health/               # Health & DB readiness controller
│   │       ├── swagger/              # OpenAPI 3.0 specification builder
│   │       └── app.module.ts         # Central Express router & module registry (/api/v1)
│   ├── admin/                        # Admin Web Dashboard (Next.js-patterned TypeScript + Tailwind)
│   │   └── src/
│   │       ├── components/           # Reusable Admin shell, KPI cards, architecture status widgets
│   │       └── AdminApp.tsx          # Admin Dashboard root container
│   └── mobile/                       # Employee Mobile App (Clean Architecture)
│       └── src/
│           ├── domain/               # Entities, repository interfaces, Luhn & purchase use-cases
│           ├── data/                 # Typed HTTP client & repository implementations
│           └── presentation/         # Mobile-first screens & state hooks (GoRouter/Riverpod mirror)
├── packages/
│   ├── shared-types/                 # Shared enums, domain models, monetary & IMEI validators
│   └── api-contracts/                # API response envelopes, pagination types, route constants
├── infrastructure/
│   ├── env/                          # Zod environment variable schema & typed config loader
│   └── storage/                      # Storage abstraction (Local private vault + S3 adapter stub)
├── prisma/
│   ├── schema.prisma                 # Active Prisma schema (28 entities, SQLite dev runtime)
│   ├── schema.postgresql.prisma      # Production PostgreSQL Prisma schema (Decimal + Timestamptz)
│   ├── migrations/                   # Versioned Prisma SQLite migrations
│   ├── migrations-pg/                # Versioned PostgreSQL DDL migration
│   └── seed.ts                       # Idempotent database seed script
├── scripts/
│   └── verify-setup.ts               # Automated architecture & DB health verification script
├── tests/
│   └── database.test.ts              # Vitest suite validating all 28 tables, relations & rules
├── docs/                             # Complete SRS, Workflows, Architecture & DB Design docs
├── src/                              # Root Vite React SPA shell routing /admin and /mobile
├── server.ts                         # Unified port-3000 HTTP entrypoint (API + Swagger + Vite SPA)
├── package.json
├── tsconfig.json
└── vite.config.ts
```

---

## 2. Separation of Concerns Rules

1. **Zero Business Logic in UI:** Neither `apps/admin` nor `apps/mobile/presentation` performs raw calculations for compliance rules, Luhn authority overrides, or database operations. All business rules execute in `apps/api` services and shared domain validators in `packages/shared-types`.
2. **Contract-First Types:** `packages/shared-types` and `packages/api-contracts` are imported by backend, admin, and mobile alike so DTO drift is caught at compile time (`npm run lint`).
3. **Database Isolation:** Only `apps/api/src/prisma` and `prisma/seed.ts` instantiate `PrismaClient`.
