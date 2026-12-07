# MAS Q TRADING — System Architecture

**Document ID:** MQT-DOC-008  
**Version:** 1.0  
**Status:** Phase 02 — Architecture & Project Initialization  

---

## 1. Architectural Vision & Environment Adaptation

The **MAS Q TRADING Used Mobile Purchase Management System** is designed as a modular monorepo unifying two front-end client experiences (**Employee Mobile App** and **Admin Web Dashboard**) over a **single central REST API** and **relational SQL database**.

### 1.1 Target Production Stack vs. Workspace Runtime Adaptation

| Layer | Target Enterprise Stack | Workspace Runnable Implementation | Justification |
|---|---|---|---|
| **Backend API** | Node.js + NestJS + TypeScript + Swagger | Modular NestJS-patterned Services/Controllers/DTOs (`apps/api`) mounted via Express + Swagger UI (`server.ts` on port `3000`) | Preserves strict controller/service/repository separation and OpenAPI docs while satisfying the single-port `3000` preview & Vite middleware constraint. |
| **Admin Web** | Next.js + TypeScript + Tailwind CSS | Modular TypeScript + Tailwind React views in `apps/admin` mounted in the unified SPA (`/admin`) | Shares `packages/shared-types` & `packages/api-contracts`, zero business logic in UI components, clean port-3000 preview execution. |
| **Employee Mobile** | Flutter + Dart (Clean Architecture, Riverpod, GoRouter, Dio) | Clean Architecture layered TypeScript Mobile App (`apps/mobile/domain`, `data`, `presentation`) mounted at `/mobile` (PWA) | Flutter/Dart SDK is not installed in the cloud build container; Clean Architecture layers in `apps/mobile` run and test immediately in the browser while mirroring Flutter's Riverpod/Repository/UseCase boundaries. |
| **Database & ORM** | PostgreSQL + Prisma ORM | Prisma ORM with dual schema parity: `prisma/schema.postgresql.prisma` (production PostgreSQL DDL) + `prisma/schema.prisma` (SQLite `file:./dev.db` for local/CI verification) | Ensures real ACID migrations, foreign keys (`PRAGMA foreign_keys = ON`), indexes, decimals, and Vitest DB integration tests run locally without requiring an external PostgreSQL daemon. |
| **File Storage** | S3-Compatible Object Storage | Abstracted `IStorageProvider` (`infrastructure/storage`) with Local Private Vault adapter + S3-compatible adapter config | Prevents public static exposure; all downloads route through authenticated RBAC endpoints. |
| **Notifications** | Firebase Cloud Messaging (FCM) + DB Inbox | `NotificationDispatcher` interface supporting persistent DB notifications + optional FCM push adapter | Works offline/without external Firebase credentials while keeping push integration cleanly pluggable. |

---

## 2. High-Level System Diagram

```
+--------------------------------+          +--------------------------------+
|   EMPLOYEE MOBILE APP (/mobile)|          |  ADMIN WEB DASHBOARD (/admin)  |
| - Clean Architecture Layers    |          | - Responsive Desktop Layout    |
| - Domain / Data / Presentation |          | - Reusable Feature Components  |
| - Camera Scan / Photo / Sign   |          | - KYC, Approvals, Reports, DB  |
+---------------+----------------+          +---------------+----------------+
                |                                           |
                +---------------------+---------------------+
                                      | HTTPS JSON / Multipart (Bearer JWT)
                                      v
+----------------------------------------------------------------------------+
|               CENTRALIZED API GATEWAY & SERVER (Port 3000)                 |
|  [Helmet Security Headers] -> [CORS] -> [Request Logger] -> [Rate Limit]   |
|  -> [/api/v1/* Versioned Router] -> [Auth Guard] -> [RBAC Guard]           |
|  -> [Zod DTO Validation] -> [Nest-Style Domain Services]                   |
|  -> [Swagger / OpenAPI Docs at /api/docs]                                  |
+-------------------------------------+--------------------------------------+
                                      |
          +---------------------------+---------------------------+
          |                           |                           |
          v                           v                           v
+-------------------+     +-----------------------+     +--------------------+
|   Prisma ORM +    |     |   Storage Provider    |     |  PDF & Audit Core  |
|   Relational DB   |     | (Private Vault / S3)  |     | - Receipt PDFs     |
| - 28 Core Tables  |     | - KYC Scans (Masked)  |     | - Delivery Challan |
| - ACID Txns       |     | - Device Photos       |     | - Immutable Audit  |
| - FK + Indexes    |     | - Signatures & PDFs   |     |   Trail Logger     |
+-------------------+     +-----------------------+     +--------------------+
```

---

## 3. Core Architectural Policies

### 3.1 Frontend / Backend Communication
- Strictly decoupled over versioned REST endpoints (`/api/v1/...`).
- Typed request/response contracts shared via `@masq/shared-types` and `@masq/api-contracts`.
- UI components contain **zero business logic, SQL logic, or secret keys**; they invoke typed API client services (`apps/mobile/src/data` and `apps/admin/src/services`).

### 3.2 Authentication & Authorization Flow
1. User submits credentials to `POST /api/v1/auth/login`.
2. Server verifies active status (`status === 'ACTIVE'`), compares `bcryptjs` password hash, enforces brute-force lockout counters, and issues a signed HMAC/JWT Bearer access token (held in memory on client — never `localStorage` for sensitive admin sessions if avoidable, or short-lived token + refresh flow).
3. Every protected route passes through:
   - `authenticate`: validates Bearer token, loads live user status & assigned `user_roles` + `permissions`.
   - `authorize(permissionCode)`: enforces granular RBAC (`purchases:create`, `kyc:approve`, `audit:read`, etc.).
   - **Row-Level Scoping**: Employees automatically scoped to `createdByUserId === req.user.id` where required.

### 3.3 API Versioning
- All REST routes mounted under `/api/v1/...`.
- Health & Swagger docs exposed at `/api/health` and `/api/docs` (plus `/api/openapi.json`).
- Breaking changes introduce `/api/v2/...` while deprecating `v1` with `Deprecation` headers.

### 3.4 Database Connection Management
- Singleton `PrismaClient` instance (`apps/api/src/prisma/prisma.service.ts`) cached across hot reloads (`globalThis.__prisma`) to prevent connection pool exhaustion.
- Enforces `PRAGMA foreign_keys = ON` on SQLite connections and pool limits (`connection_limit`) on PostgreSQL.
- Multi-table mutations (creating a Purchase + Items + Devices + IMEIs + StatusHistory + TermsAcceptance + AuditLog) execute strictly inside `prisma.$transaction(async (tx) => { ... })`.

### 3.5 File Upload Architecture
- Multipart/base64 uploads validated for **MIME type allowlist** (`image/jpeg`, `image/png`, `image/webp`, `application/pdf`), max size (`5 MB` images, `10 MB` PDFs), and magic bytes where applicable.
- Server generates a unique `referenceNumber` (`MQT-DOC-YYYYMMDD-XXXX`), computes `sha256Checksum`, writes to private storage (`storage/private/...` or S3 bucket), and persists metadata in `file_metadata`.
- Files are **never** served via public static folders; downloads route through `GET /api/v1/files/:referenceNumber` after RBAC & audit checks.

### 3.6 PDF Generation Architecture
- Server-side deterministic PDF generation service reads:
  1. Active `company_settings` & `document_templates` (Company Letterhead, logo, tax ID, footer).
  2. Immutable `purchase_receipts` / `delivery_challans` snapshot + linked `digital_signatures` + `terms_acceptances` snapshot.
- Generated PDFs are assigned unique reference numbers (`MQT-RCP-...` or `MQT-DC-...`), stored in private file storage, and indexed in `file_metadata`.

### 3.7 Error Handling & Logging
- **Central Error Filter:** Catches `ZodError` (`400`), `AppError` (`4xx`), Prisma `P2002` unique conflict (`409`), Prisma `P2025` not found (`404`), and unexpected errors (`500` with sanitized message — never leaking stack traces or DB connection strings in production).
- **Structured JSON Logging:** Every request logs `requestId`, `method`, `path`, `statusCode`, `durationMs`, and `userId` (redacting `password`, `token`, `aadhaar`, `idNumber`, `bankAccount`).

### 3.8 Configuration & Environments
- Validated at boot using `zod` (`infrastructure/env/env.schema.ts`). Fails fast if required secrets or paths are missing in production.
- Environments:
  - `development`: local SQLite/Postgres, verbose request logs, Swagger UI enabled.
  - `staging`: PostgreSQL + S3-compatible bucket + HTTPS + Swagger protected.
  - `production`: PostgreSQL pooled connection + S3 KMS encryption + strict CORS + rate limiting + automated daily backups.

### 3.9 Security Boundaries
1. **Network / Edge:** Helmet security headers, strict CORS allowlist (no wildcard `*` on authenticated routes), JSON body size limits.
2. **Application:** Zod schema validation on all inputs, `bcryptjs` hashing, parameterized Prisma queries (zero raw string SQL interpolation), path-traversal confinement (`path.resolve` + `startsWith(baseDir + path.sep)`).
3. **Data / PII:** Aadhaar/Govt ID numbers **never** stored as searchable plaintext; only verification provider reference + last-4 masked display stored alongside explicit `verification_consents`.
