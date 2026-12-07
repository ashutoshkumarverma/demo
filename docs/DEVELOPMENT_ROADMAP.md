# MAS Q TRADING — 14-Phase Development Roadmap & Verification Plan

**Document ID:** MQT-DOC-007  
**Version:** 1.0  
**Status:** Draft — Pending Client Approval  

---

## 1. Guiding Engineering Principles
- **Centralized Single Source of Truth:** Employee Mobile App and Admin Web Dashboard consume the same Express REST API and relational database.
- **Migration-First Schema Discipline:** Every schema change is version-controlled via Drizzle ORM migrations; no ad-hoc manual table mutations.
- **Test-Verified Delivery:** Every core phase includes automated unit & integration tests (Vitest / Supertest) plus API documentation updates before proceeding.
- **Phase Compatibility:** Each phase builds cleanly atop prior phases without breaking existing working flows.

---

## 2. Phase-by-Phase Roadmap (Phases 01 – 14)

### Phase 01 — Requirement Analysis & Complete Project Blueprint *(Current Phase)*
- **Deliverables:** `PROJECT_OVERVIEW.md`, `SRS.md`, `BUSINESS_WORKFLOW.md`, `USER_ROLES.md`, `FEATURE_MATRIX.md`, `OPEN_QUESTIONS.md`, `DEVELOPMENT_ROADMAP.md`.
- **Gate:** Client review & approval of blueprint and open question defaults.

### Phase 02 — System Architecture, Database Schema & Migrations
- **Deliverables:** Provision PostgreSQL database, design full ER diagram & Drizzle schema (`users`, `branches`, `sellers`, `seller_kyc_records`, `brands`, `models`, `condition_grades`, `purchase_transactions`, `devices`, `device_photos`, `delivery_challans`, `delivery_challan_items`, `documents`, `terms_versions`, `company_letterhead`, `app_settings`, `audit_logs`, `notifications`, `system_backups`), versioned initial migration, seed script (initial Super Admin, default T&C, default condition grades, starter brands/models), and `/docs/DATABASE_SCHEMA.md`.
- **Verification:** Migration up/down tests, foreign-key constraint verification.

### Phase 03 — Backend Core, Authentication, RBAC & Audit Middleware
- **Deliverables:** Express server architecture (`server.ts`), security middleware (Helmet, rate limiter, CORS), Argon2/bcrypt password hashing, JWT/HttpOnly session auth, RBAC middleware (`requireRole`, `requireActiveUser`), Employee Registration & Admin Approval endpoints, Audit Logging service, and API docs (`/docs/API_SPEC.md`).
- **Tests:** Auth unit & integration tests (login, lockout, pending approval rejection, RBAC 403 enforcement, immutable audit log creation).

### Phase 04 — Master Data & Configuration APIs (Employees, Catalog, Letterhead, Settings)
- **Deliverables:** REST APIs for Branch Management, Employee Management, Mobile Brands/Models/Variants, Condition Grades & Checklists, Company Letterhead upload & config, Versioned Terms & Conditions, and Application Settings.
- **Tests:** CRUD validation tests, soft-archive integrity tests, non-admin access denial tests.

### Phase 05 — Seller Registration, KYC Verification & Secure Document Storage
- **Deliverables:** Secure file upload pipeline (MIME validation, size limits, SHA-256 hashing, private disk/object storage), authenticated document streaming endpoint (`/api/documents/:id`), Seller CRUD & blacklist logic, KYC submission & Admin Approve/Reject workflow, PII masking middleware.
- **Tests:** File type spoofing rejection, PII masking verification for Employee vs. Admin, KYC state transition tests.

### Phase 06 — IMEI Engine, Multi-Device Purchase Transactions & Digital Signatures
- **Deliverables:** 15-digit Luhn IMEI validator, real-time cross-field (`IMEI-1` / `IMEI-2`) duplicate detection endpoint, atomic Transaction ID generator (`MQT-PUR-YYYYMMDD-XXXX`), multi-device purchase transaction API (`DRAFT` $\rightarrow$ `PENDING_APPROVAL` / `COMPLETED` / `REJECTED` / `VOIDED`), T&C snapshot binding, signature image persistence, and Admin Approval/Void endpoints.
- **Tests:** Concurrent Transaction ID uniqueness tests, Luhn algorithm unit tests, cross-field duplicate IMEI tests, transaction total integrity tests, immutability & void reversal tests.

### Phase 07 — PDF Engine (Company Letterhead, Purchase Receipts & Delivery Challans)
- **Deliverables:** Server-side PDF generation engine rendering configured Company Letterhead, verification QR code, itemized device tables, seller signature, and T&C excerpt; Delivery Challan CRUD (`MQT-DC-YYYYMMDD-XXXX`), device transit lock checks, and Challan PDF generator.
- **Tests:** PDF generation integration tests (1-device, 25-device multi-page pagination, missing optional fields, Challan active-device duplicate prevention).

### Phase 08 — Admin Web Dashboard: Core Operations UI
- **Deliverables:** Desktop-first Admin Dashboard shell (`/admin`) with Executive Overview KPIs, Employee Management, Seller & KYC Side-by-Side Verification Queue, Brand/Model/Condition Catalog Manager, and Purchase Transactions Console (Detail drawer, photo lightbox, Approve/Reject/Void, PDF Receipt download).
- **Verification:** End-to-end verification against live backend APIs; zero mock data.

### Phase 09 — Employee Mobile Application UI (Field Procurement App)
- **Deliverables:** Mobile-first PWA interface (`/mobile`) with Login/Register, Mobile Home, Quick IMEI Lookup, Seller Search & KYC Capture, 4-Step Multi-Device Purchase Wizard (with auto-saved draft resilience), Camera Barcode Scanner (`@zxing/browser` / `html5-qrcode`) + manual fallback, Multi-Angle Camera Photo Capture with compression, Touch Digital Signature Pad, Receipt PDF viewer/share, and My Purchases History.
- **Verification:** Viewport testing (360px–430px), camera permission fallback testing, full end-to-end purchase submission from mobile UI visible immediately in Admin Dashboard.

### Phase 10 — Delivery Challans UI, IMEI Registry & Document Vault
- **Deliverables:** Admin & Mobile Delivery Challan management UIs, Global IMEI Registry & Duplicate Alert investigation view, and Admin Document Storage Vault with type/date/entity filters.
- **Verification:** Cross-interface challan creation $\rightarrow$ dispatch $\rightarrow$ warehouse receipt confirmation test.

### Phase 11 — Reporting & Analytics Suite (4 Report Modules + Exports)
- **Deliverables:** Backend SQL aggregation endpoints + Admin Reports Center UI for (1) Daily Purchase Reports, (2) Party-Wise Reports, (3) Brand/Model-Wise Reports, and (4) Employee-Wise Reports, complete with interactive charts, drill-downs, CSV export, and Branded PDF Report export.
- **Tests:** Aggregation accuracy tests verifying report sums match ledger totals across `COMPLETED` vs. `VOIDED` transactions.

### Phase 12 — Notifications, Audit Log Viewer, Letterhead Preview & Settings UI
- **Deliverables:** Real-time/polling Notification Center for both Mobile App and Admin Dashboard, Admin Audit Log Viewer with before/after JSON diff inspector, WYSIWYG Company Letterhead Configurator, and Application Settings & T&C Version Editor UI.
- **Verification:** Policy change in Admin Settings verified to enforce immediately in Employee Mobile App.

### Phase 13 — Database Backup, Recovery & Security Hardening
- **Deliverables:** Automated & on-demand Backup Service with SHA-256 checksums, Admin Backup & Recovery Console (backup trigger, download, guarded restore with pre-restore safety snapshot), full security audit (rate-limiting, header hardening, input sanitization, PII exposure check).
- **Tests:** Automated backup creation, corrupted file rejection, and full round-trip backup-and-restore integration test.

### Phase 14 — Comprehensive QA, End-to-End Integration Testing, Documentation & Production Readiness
- **Deliverables:** Full automated test suite execution (unit + API integration + UI E2E flows across Mobile & Admin), load/performance verification on IMEI search & PDF rendering, finalized API & Deployment documentation, and production build/deployment verification.
- **Gate:** 100% passing test suite, zero critical/high security issues, zero lint/type errors, and clean production build.
