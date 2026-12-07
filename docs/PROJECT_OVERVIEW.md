# MAS Q TRADING — Used Mobile Purchase Management System
## Project Overview & Architectural Blueprint

**Document ID:** MQT-DOC-001  
**Version:** 1.0 (Requirement Analysis & Blueprint)  
**Status:** Draft — Pending Client Approval  

---

## 1. Executive Summary

**MAS Q TRADING – Used Mobile Purchase Management System** is an internal enterprise operations and digital documentation platform built specifically for MAS Q TRADING's used mobile phone procurement operations.

The company purchases used mobile devices from walk-in individuals, independent dealers, and business entities. Historically, such procurement relies on paper registers, scattered chat photos, manual Excel sheets, and ad-hoc PDFs—creating audit risk, IMEI duplication, missing KYC records, and delayed reporting.

This system unifies procurement onto **one central backend and database** serving two purpose-built interfaces:
1. **Employee Mobile Application** — A mobile-first field procurement interface designed for fast seller onboarding, KYC document capture, camera-based IMEI/serial scanning, device condition grading, multi-angle photography, terms acceptance, digital signature capture, and instant receipt generation.
2. **Admin Web Dashboard** — A desktop-oriented operations, compliance, and analytics command center for managing employees, verifying KYC, reviewing high-value or flagged purchases, managing brand/model catalogs, generating delivery challans, configuring company letterhead, running business reports, inspecting audit logs, and executing database backups.

> **Critical Scope Clarification:** This system is strictly an **internal procurement and compliance documentation system**. It is **not** an e-commerce storefront, public marketplace, or retail point-of-sale (POS) for selling phones to consumers.

---

## 2. Business Objectives

| Objective ID | Business Goal | Measurable Outcome |
|---|---|---|
| OBJ-01 | Eliminate paper-based purchase registers | 100% of device purchases recorded with unique Transaction IDs and digital signatures |
| OBJ-02 | Enforce KYC & legal compliance | Zero completed purchases without linked verified/recorded seller identity & T&C acceptance |
| OBJ-03 | Prevent duplicate / fraudulent IMEI procurement | Real-time IMEI-1, IMEI-2, and Serial Number duplicate detection prior to payout |
| OBJ-04 | Standardize device grading & valuation | Structured condition checklists and mandatory device photo evidence per unit |
| OBJ-05 | Streamline official documentation | Instant branded PDF Purchase Receipts and Delivery Challans retrievable at any time |
| OBJ-06 | Provide real-time management visibility | Live daily, party-wise, brand/model-wise, and employee-wise reporting |
| OBJ-07 | Ensure complete accountability | Immutable audit logs for every login, edit, approval, export, and backup |

---

## 3. System Scope

### 3.1 In-Scope
- Role-based Authentication & Employee Lifecycle Management (Admin & Field Employee).
- Seller / Party Management (Individuals, Dealers, Businesses) with KYC document & live photo capture.
- Master Catalog Management (Mobile Brands, Models, Storage/RAM Variants, Condition Grades & Checklists).
- Multi-Device Purchase Transactions (1 transaction $\rightarrow$ $N$ devices, each with independent IMEI/serial, grade, photos, and price).
- Camera-assisted IMEI / Serial Barcode Scanning + Luhn IMEI validation + Duplicate Detection.
- Versioned Terms & Conditions Acceptance + HTML5 Canvas Digital Signature Capture.
- Dynamic Branded PDF Generation (Purchase Receipts & Delivery Challans) using configurable Company Letterhead.
- Document Storage Vault (KYC images, device photos, signatures, generated PDFs).
- Reporting & Analytics Suite (Daily, Party-wise, Brand/Model-wise, Employee-wise) with CSV/PDF export.
- In-app Notifications, Immutable Audit Logs, Application Settings, and Database Backup & Recovery.

### 3.2 Out-of-Scope (Confirmed)
- Public customer-facing e-commerce website or mobile shopping app.
- Shopping cart, wishlist, public product catalog, or online checkout for buyers.
- Retail sales invoicing, consumer warranty sales, or B2C CRM.
- Third-party payment gateway integration for consumer credit card checkout (payout tracking is recorded as internal payment reference metadata unless automated payout APIs are explicitly requested later).

---

## 4. Dual-Interface Unified Architecture

Both interfaces communicate exclusively with a **single centralized backend API** and **single centralized database** so that a purchase recorded on an employee's phone appears immediately in the Admin Dashboard.

```
+-----------------------------------+       +-----------------------------------+
|     EMPLOYEE MOBILE APP (PWA)     |       |     ADMIN WEB DASHBOARD (SPA)     |
|  - Mobile-first ergonomic UI      |       |  - Desktop-first analytical UI    |
|  - Camera IMEI/Barcode Scanner    |       |  - KYC & Purchase Approval Queue  |
|  - Multi-angle Photo Capture      |       |  - Catalog, Letterhead & Settings |
|  - Touch Digital Signature Pad    |       |  - Reports, Audit Logs & Backups  |
+-----------------+-----------------+       +-----------------+-----------------+
                  |                                           |
                  +---------------------+---------------------+
                                        |
                                        v  HTTPS / REST JSON + Auth JWT/Session
                  +-------------------------------------------+
                  |       CENTRALIZED APPLICATION SERVER      |
                  |  - Auth & RBAC Middleware                 |
                  |  - Validation & Business Rules Engine     |
                  |  - IMEI Duplicate & Luhn Validator        |
                  |  - PDF Generator (Receipts & Challans)    |
                  |  - Audit Logger & Notification Service    |
                  |  - Backup & Recovery Service              |
                  +---------------------+---------------------+
                                        |
              +-------------------------+-------------------------+
              |                                                   |
              v                                                   v
+---------------------------+                       +---------------------------+
|    CENTRAL DATABASE       |                       |   SECURE FILE STORAGE     |
| (PostgreSQL / Relational) |                       | - KYC ID Front/Back       |
| - Users, Sellers, KYC     |                       | - Device Photos           |
| - Brands, Models, Grades  |                       | - Signature PNGs          |
| - Transactions & Devices  |                       | - Company Logo & PDFs     |
| - Challans, Audit, Config |                       | - Encrypted DB Backups    |
+---------------------------+                       +---------------------------+
```

---

## 5. Confirmed Requirements vs. Working Assumptions

### 5.1 Confirmed Requirements (Directly from Client Brief)
1. System is strictly for **purchasing used mobile phones** (not selling / no cart / no marketplace).
2. Two separate UIs: **Employee Mobile App** and **Admin Web Dashboard** sharing one central backend & database.
3. All 26 required functional modules (Auth, Employees, Sellers, KYC, Brands/Models, Condition/Specs, IMEI/Serial scan, Photos, Purchase Transactions, Multi-device purchases, T&C acceptance, Digital Signature, PDF Receipt, Delivery Challan, Letterhead config, 4 Report types, IMEI search/duplicate check, Document storage, Audit logs, Notifications, DB Backup/Recovery, App Settings).
4. Every purchase has a **unique Transaction ID** and is linked to a **Seller**.
5. Every device has its **own device record** and **IMEI/serial information** where applicable.
6. One transaction can include **multiple devices**.
7. **Terms acceptance** is recorded per applicable purchase.
8. **Purchase receipts** and **Delivery challans** must be retrievable later.
9. Strict **RBAC**: Admin views all authorized records; Employees only access records permitted by their role.

### 5.2 Working Assumptions (Pending Confirmation in `OPEN_QUESTIONS.md`)
1. **Delivery Mode for Employee Mobile App:** Delivered as a responsive, installable **Mobile-First Web App / PWA** accessible via `/mobile` (or responsive viewport routing) using WebRTC `getUserMedia` for camera scanning & photography, ensuring instant cross-device deployment on Android & iOS alongside the `/admin` dashboard from one unified codebase. (Can also wrap via Capacitor if native store APK is needed later.)
2. **Primary Currency & Tax Context:** Default currency configurable in Application Settings (assumed INR `₹` or AED `AED` / USD `$` until confirmed; tax/GST fields optional per seller type).
3. **IMEI Duplicate Policy:** Exact IMEI match against a non-voided existing purchase triggers a hard block for Employees and requires explicit Admin override with mandatory reason logged in the audit trail (in case of legitimate buyback-resale-repurchase cycles).
4. **Transaction Approval Workflow:** Standard purchases within an employee's configured limit complete immediately upon signature; purchases exceeding configurable thresholds or flagged with KYC/IMEI warnings enter `PENDING_APPROVAL` for Admin sign-off.
5. **Account Provisioning:** Self-registration creates an account in `PENDING_APPROVAL` status; an Admin must activate and assign role/limits before the employee can log purchases.

---

## 6. Dependencies & Third-Party Integrations

| Category | Technology / Integration | Purpose | Mandatory / Optional |
|---|---|---|---|
| **Backend Runtime** | Node.js + Express + TypeScript | Unified REST API, RBAC, business rules, file streaming | Mandatory |
| **Database & ORM** | PostgreSQL (Cloud SQL) + Drizzle ORM (with versioned migrations) | ACID relational integrity for transactions, IMEIs, KYC, audit logs | Mandatory |
| **Barcode / IMEI Scan** | Browser Camera API (`getUserMedia`) + `html5-qrcode` / `@zxing/browser` | Scan IMEI barcodes from phone box or `*#06#` screen | Mandatory |
| **PDF Generation** | `pdfkit` or headless HTML-to-PDF | Server-side deterministic PDF generation for Receipts & Challans | Mandatory |
| **Digital Signature** | HTML5 Canvas (`signature_pad`) | Smooth touch/mouse seller & employee signature capture | Mandatory |
| **Object / File Storage** | Encrypted server filesystem / Cloud Object Storage (S3/GCS) | Storing KYC scans, device photos, logos, signatures, PDFs | Mandatory |
| **Image Processing** | `sharp` or client canvas compression | Resize/compress field photos for fast mobile upload & storage efficiency | Recommended |
| **SMS / Email / WhatsApp** | SMTP (Nodemailer) / Twilio / WhatsApp Business API | Optional digital receipt delivery & employee OTP alerts | Optional (Phase 10+) |
| **External IMEI Check** | GSMA / CheckMEND / Carrier Blacklist API | Optional stolen/lost IMEI verification API if subscribed by client | Optional |

---

## 7. Legal, Regulatory & Security Considerations

1. **KYC & Sensitive PII Protection:**
   - Government ID images (National ID, Passport, Driver's License, Tax ID) and seller bank details are **high-sensitivity PII**.
   - Files must never be exposed via unauthenticated public static URLs; all document access must route through authenticated, RBAC-checked API endpoints (`/api/documents/:id`) with audit logging.
   - Full ID numbers should be encrypted at rest or stored securely and **masked** in general list views (e.g., `XXXX-XXXX-4321`), revealing full numbers only to authorized Admins with audit logging.
2. **Stolen Property & Indemnity Compliance:**
   - Used mobile trading carries legal risk regarding stolen devices. Every purchase must record seller photo, ID proof, device IMEI, timestamp, employee ID, and signed ownership/indemnity declaration (`Terms & Conditions`).
3. **Electronic Signature & Record Immutability:**
   - Once a purchase is finalized (`COMPLETED`), financial amounts, IMEIs, seller linkage, accepted T&C version text, and signature image become **immutable**. Corrections require an Admin-authorized void/reversal workflow preserving full audit history.
4. **Authentication & Transport Security:**
   - Passwords hashed with `argon2` or `bcrypt` (cost $\ge 12$).
   - HttpOnly, Secure, SameSite cookies or short-lived JWT + refresh rotation; strict CORS and rate-limiting on login and IMEI search endpoints.
   - Zero secrets in client bundles or version control.
5. **Data Retention & Backup Security:**
   - Backups must be restricted to Super Admin/Admin, integrity-checked (SHA-256), and stored securely because backup archives contain KYC PII.
