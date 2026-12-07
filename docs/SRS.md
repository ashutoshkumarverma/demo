# MAS Q TRADING — Software Requirements Specification (SRS)

**Document ID:** MQT-DOC-002  
**Version:** 1.0  
**Status:** Draft — Pending Client Approval  

---

## 1. Introduction

### 1.1 Purpose
This Software Requirements Specification (SRS) defines the complete functional, non-functional, data, interface, and acceptance criteria for the **MAS Q TRADING Used Mobile Purchase Management System**. It serves as the authoritative engineering contract for database design, API architecture, Employee Mobile App UI, Admin Web Dashboard UI, and automated testing.

### 1.2 Definitions & Acronyms
- **Seller / Party:** An individual, independent mobile dealer, or business selling used mobile phone(s) to MAS Q TRADING.
- **KYC:** Know Your Customer — identity verification records (ID number, front/back document photos, seller live photo).
- **IMEI:** International Mobile Equipment Identity (15-digit unique hardware identifier validated via Luhn algorithm).
- **Purchase Transaction:** A single procurement event identified by a unique Transaction ID containing 1 or more purchased devices.
- **Purchase Receipt:** Official branded PDF confirming device purchase, seller details, T&C acceptance, and signature.
- **Delivery Challan:** Official branded dispatch/handover document listing devices/IMEIs moved or handed over (e.g., bulk dealer pickup, branch-to-warehouse transfer).
- **RBAC:** Role-Based Access Control.

---

## 2. Functional Requirements (All 26 Modules)

### FR-01: Secure Login & Registration
- **Description:** Authenticate users (Admin & Employees) and support controlled employee registration.
- **Requirements:**
  - FR-01.1: Login via Email/Phone + Password with rate limiting (max 5 failed attempts $\rightarrow$ temporary lockout).
  - FR-01.2: Employee registration form capturing Full Name, Phone, Email, Branch, and Password; newly registered accounts default to `PENDING_APPROVAL` and cannot access operational endpoints until approved by Admin.
  - FR-01.3: Password strength enforcement (min 8 chars, uppercase, lowercase, number/special char).
  - FR-01.4: Logout invalidates active session/token; expired sessions redirect cleanly to Login.
  - FR-01.5: Password reset/change workflow (Admin-initiated reset + user change-password).
- **Acceptance Criteria:** Unauthenticated requests to any `/api/*` operational route return `401 Unauthorized`; disabled/pending accounts cannot log in and display a clear status message.

### FR-02: Employee Management
- **Description:** Admin lifecycle management of staff using the Employee Mobile App and Admin Dashboard.
- **Requirements:**
  - FR-02.1: Admin can Create, View, Edit, Activate, Suspend, and Approve employees.
  - FR-02.2: Assign Role (`SUPER_ADMIN`, `ADMIN`, `SUPERVISOR`, `EMPLOYEE`), Branch/Location, Employee Code, and Max Single-Transaction Approval Limit.
  - FR-02.3: Suspending an employee immediately revokes active sessions and blocks new transactions while preserving historical records linked to that employee.
- **Acceptance Criteria:** Suspended employee receives `403/401` on next API call; historical purchases continue to display the employee's name and code.

### FR-03: Seller / Party Registration
- **Description:** Maintain centralized directory of individuals, dealers, and business sellers.
- **Requirements:**
  - FR-03.1: Support Seller Types: `INDIVIDUAL`, `DEALER`, `BUSINESS`.
  - FR-03.2: Required fields: Full Name / Business Name, Primary Phone (unique check), Address/City. Optional/conditional fields: Secondary Phone, Email, Contact Person (for dealers/businesses), Tax/GST/Trade License ID, Preferred Payout Details (Bank Account / IFSC / IBAN / UPI).
  - FR-03.3: Quick search by Phone, Name, or ID number during purchase creation to reuse existing verified sellers without duplicating records.
  - FR-03.4: Flag/Blacklist capability (Admin can mark a suspicious seller as `BLOCKED`, preventing employees from completing purchases with them).
- **Acceptance Criteria:** Duplicate primary phone number triggers warning and offers to load existing seller profile; blocked sellers cannot be attached to a new completed purchase.

### FR-04: Identity Verification & KYC
- **Description:** Capture and verify legal identity documents for every seller.
- **Requirements:**
  - FR-04.1: Select ID Document Type (National ID, Passport, Driver's License, Business Trade License, Tax ID — configurable).
  - FR-04.2: Capture Document Number, Front Image, Back Image (optional for single-side docs like Passport), and Live Seller Photo/Selfie.
  - FR-04.3: KYC Verification States: `UNVERIFIED`, `PENDING_REVIEW`, `VERIFIED`, `REJECTED` (with mandatory rejection reason).
  - FR-04.4: Configurable policy: Allow Employee to submit purchase with `PENDING_REVIEW` KYC (or require `VERIFIED` KYC before payout/completion).
  - FR-04.5: Mask sensitive ID numbers in standard list views; log every full-ID view or document download in Audit Logs.
- **Acceptance Criteria:** Completed purchase cannot finalize unless seller has at least one attached KYC record meeting configured policy rules.

### FR-05: Mobile Phone Brand & Model Management
- **Description:** Standardized master catalog of brands, models, and hardware variants.
- **Requirements:**
  - FR-05.1: Admin CRUD for Brands (e.g., Apple, Samsung, OnePlus, Xiaomi) with active/archived toggle.
  - FR-05.2: Admin CRUD for Models under each Brand, including Storage options (e.g., 64GB, 128GB, 256GB, 512GB, 1TB), RAM options, Network type (4G/5G), and Dual-SIM support flag.
  - FR-05.3: Optional reference guide prices per grade for employee guidance (non-binding unless locked by setting).
  - FR-05.4: Searchable dropdowns in Employee Mobile App; soft-archive prevents breaking historical device records.
- **Acceptance Criteria:** Archiving a brand/model hides it from new purchase selection while keeping all past purchase records intact.

### FR-06: Device Condition & Specification Management
- **Description:** Capture standardized technical specs and physical/functional condition per device.
- **Requirements:**
  - FR-06.1: Device specifications per item: Brand, Model, Storage, RAM, Color, Warranty Status.
  - FR-06.2: Configurable Condition Grades (e.g., `Grade A - Mint`, `Grade B - Good`, `Grade C - Fair`, `Grade D - Damaged/Parts`).
  - FR-06.3: Structured Functional Checklist (configurable items): Display/Touch, Battery Health %, Face ID/Biometrics, Front/Rear Cameras, Speaker/Mic, Charging Port, Network/Wi-Fi, Body/Frame Dents, Liquid Damage Indicator, Factory Reset/iCloud/FRP Lock Cleared.
  - FR-06.4: Included Accessories flags: Original Box, Original Bill/Invoice, Charger/Cable, Earphones.
- **Acceptance Criteria:** Employee cannot advance past device entry step without selecting Condition Grade and completing mandatory lock-clearance / checklist items.

### FR-07: IMEI & Serial Number Scanning
- **Description:** Accurate, validated capture of device identifiers.
- **Requirements:**
  - FR-07.1: Support `IMEI-1` (15 digits), optional `IMEI-2` (15 digits for dual-SIM), and `Serial Number`.
  - FR-07.2: Camera scanner using device camera to decode 1D/2D barcodes (Code 128, QR) from device boxes or `*#06#` screens, with manual entry fallback.
  - FR-07.3: Real-time 15-digit **Luhn Check-Digit Validation** on IMEI-1 and IMEI-2 (with explicit Admin-configurable override only for damaged/non-cellular serial-only devices).
  - FR-07.4: Automatic real-time duplicate check against database as soon as IMEI/Serial is scanned/entered.
- **Acceptance Criteria:** Invalid 14-digit or failed-Luhn IMEI shows immediate inline error; scanning a valid barcode populates the IMEI field cleanly within 1 second.

### FR-08: Product Photograph Capture
- **Description:** Capture verifiable visual evidence of every purchased device.
- **Requirements:**
  - FR-08.1: Camera capture and file upload support in Employee Mobile App with automatic client-side image compression (target $\le 1.5\text{ MB}$ per image).
  - FR-08.2: Tagged photo slots: `FRONT_SCREEN`, `BACK_PANEL`, `SIDES_FRAME`, `IMEI_SCREEN`, `DAMAGE_CLOSEUP`, `ACCESSORIES_BOX`.
  - FR-08.3: Configurable minimum required photo count (default: minimum 2 — Front & Back — before submission).
  - FR-08.4: Thumbnail preview, delete/retake before submission, and full-resolution lightbox inspection in Admin Dashboard.
- **Acceptance Criteria:** Submitting a device with fewer than the configured minimum required photos is blocked with an actionable error.

### FR-09: Purchase Transaction Management
- **Description:** Core procurement ledger linking Seller, Employee, Devices, Payment, T&C, and Signature.
- **Requirements:**
  - FR-09.1: Auto-generated unique **Transaction ID** (e.g., `MQT-PUR-20261206-0001`), server-assigned inside an atomic DB transaction to guarantee zero collisions.
  - FR-09.2: Lifecycle Statuses: `DRAFT`, `PENDING_APPROVAL`, `COMPLETED`, `REJECTED`, `VOIDED`.
  - FR-09.3: Capture Purchase Date/Time, Branch, Payment Method (`CASH`, `BANK_TRANSFER`, `UPI`, `CHEQUE`, `CREDIT_ADJUSTMENT`), Payment Reference/UTR, Total Amount (auto-summed from device line items), and Remarks.
  - FR-09.4: Transactions exceeding employee's `max_purchase_limit` or flagged by duplicate/KYC rules automatically route to `PENDING_APPROVAL` for Admin review.
  - FR-09.5: Employees can save `DRAFT` transactions and resume them; once `COMPLETED`, edits are blocked (only Admin can `VOID` with mandatory reason).
- **Acceptance Criteria:** Every completed transaction has a unique Transaction ID, linked Seller ID, Employee ID, $\ge 1$ Device record, recorded total matching sum of device prices, T&C acceptance, and Seller signature.

### FR-10: Multiple-Device Purchases
- **Description:** Support buying multiple phones from a single seller (especially dealers/businesses) in one transaction.
- **Requirements:**
  - FR-10.1: Add, edit, duplicate-specs (for fast bulk entry of identical models), and remove device line items within a single transaction.
  - FR-10.2: Each device item maintains its own unique Device Record ID, IMEI-1/2, Serial, Condition Grade, Checklist, Photos, and Agreed Purchase Price.
  - FR-10.3: Real-time validation ensures no two devices within the *same* multi-device transaction share the same IMEI-1, IMEI-2, or Serial Number.
  - FR-10.4: Transaction subtotal and total device count recalculate dynamically.
- **Acceptance Criteria:** A single transaction containing 5 devices creates 1 transaction header row and 5 distinct device rows, all itemized individually on the PDF receipt.

### FR-11: Terms and Conditions Acceptance
- **Description:** Legal agreement capture binding the seller per purchase.
- **Requirements:**
  - FR-11.1: Admin manages versioned Terms & Conditions text in Application Settings (e.g., `v1.0`, `v1.1`).
  - FR-11.2: Employee Mobile App displays the active T&C text (or expandable legal summary) to the seller before signing.
  - FR-11.3: Mandatory explicit acceptance checkbox ("Seller confirms legal ownership and accepts Terms & Conditions") stored with `tc_version_id`, `accepted_at` timestamp, and immutable snapshot of T&C text/hash on the transaction.
- **Acceptance Criteria:** Purchase submission fails without explicit T&C acceptance; later edits to global T&C settings do not alter historical transaction T&C snapshots.

### FR-12: Digital Signature Workflow
- **Description:** Capture legally traceable handwritten digital signatures on screen.
- **Requirements:**
  - FR-12.1: Responsive touch/stylus/mouse signature canvas with Clear and Undo controls.
  - FR-12.2: Mandatory **Seller Signature**; optional configurable **Employee/Witness Signature**.
  - FR-12.3: Signature exported as transparent PNG, uploaded to secure document storage, and bound to transaction ID + timestamp + device/user metadata.
  - FR-12.4: Embedded directly onto the Purchase Receipt PDF and viewable in Admin Transaction Detail.
- **Acceptance Criteria:** Empty/blank canvas cannot be submitted; saved signature PNG renders crisply inside the generated PDF receipt.

### FR-13: Purchase Receipt PDF Generation
- **Description:** Generate and archive official printable/shareable Purchase Receipts.
- **Requirements:**
  - FR-13.1: Uses configured Company Letterhead (logo, company name, address, tax ID, contact info).
  - FR-13.2: Displays Transaction ID, Date/Time, Employee Name/Code, Seller Name, Phone, Masked/Verified ID Reference, Payment Mode & Reference.
  - FR-13.3: Itemized table of every device: S.No, Brand/Model/Storage, IMEI-1, IMEI-2/Serial, Condition Grade, Accessories, Unit Price.
  - FR-13.4: Total Quantity, Total Amount (numeric + in words), T&C summary/version, Seller Signature block, Authorized Signatory block, and verification QR code.
  - FR-13.5: Retrievable and downloadable on-demand anytime by Admin (all) and Employee (permitted records).
- **Acceptance Criteria:** PDF downloads with status `200`, `application/pdf`, accurate totals matching database records, and clean page breaks for 1 to 50+ devices.

### FR-14: Delivery Challan Generation
- **Description:** Generate official Delivery Challans when devices are transported, picked up in bulk, or transferred between locations.
- **Requirements:**
  - FR-14.1: Unique Challan ID (e.g., `MQT-DC-20261206-0001`).
  - FR-14.2: Can be generated directly from one or more Purchase Transactions OR by selecting purchased devices awaiting transit/handover.
  - FR-14.3: Captures Dispatch Date, From Location/Party, To Location/Warehouse, Carrier/Courier/Driver Name, Vehicle Number (optional), Contact Phone, Purpose (`DEALER_PICKUP`, `BRANCH_TRANSFER`, `WAREHOUSE_INWARD`, `REPAIR_TRANSIT`), and Remarks.
  - FR-14.4: Lists itemized devices with IMEIs, tracks Challan Status (`DRAFT`, `DISPATCHED`, `RECEIVED`, `CANCELLED`), and generates a branded Delivery Challan PDF with sender/receiver signature blocks.
- **Acceptance Criteria:** Every challan records linked device IDs, prevents duplicating an already in-transit device onto another active challan, and generates a retrievable PDF.

### FR-15: Company Letterhead Configuration
- **Description:** Admin self-service branding configuration for all official PDFs.
- **Requirements:**
  - FR-15.1: Upload Company Logo (PNG/JPG/SVG) and Authorized Stamp/Signature image.
  - FR-15.2: Configure Legal Company Name, Tagline, Registered Address, Phone, Email, Website, Tax/GST/TRN Number, and Footer Disclaimer Text.
  - FR-15.3: Live preview of letterhead header & footer inside Admin Dashboard before saving.
- **Acceptance Criteria:** Updating letterhead immediately reflects on newly generated Purchase Receipts and Delivery Challans.

### FR-16: Daily Purchase Reports
- **Description:** Operational daily procurement summary and drill-down.
- **Requirements:**
  - FR-16.1: Filter by Date / Date Range, Branch, Status, Payment Method.
  - FR-16.2: Displays KPI cards: Total Transactions, Total Devices Purchased, Total Purchase Value, Average Device Cost, Payment Mode Breakdown.
  - FR-16.3: Daily trend chart/table + transaction drill-down + CSV and PDF export.
- **Acceptance Criteria:** Sum of daily report totals matches exact SQL aggregate of `COMPLETED` transactions for the selected filter range.

### FR-17: Party-Wise Purchase Reports
- **Description:** Procurement analytics grouped by Seller / Dealer / Business.
- **Requirements:**
  - FR-17.1: Filter by Seller Type (`INDIVIDUAL`, `DEALER`, `BUSINESS`), Date Range, KYC Status.
  - FR-17.2: Metrics per seller: Total Transactions, Total Units Sold to Company, Total Value Paid, Average Unit Price, Last Purchase Date.
  - FR-17.3: Click-through to Seller Profile and complete purchase ledger + CSV/PDF export.
- **Acceptance Criteria:** Accurately aggregates multi-device transactions per seller without double-counting transaction headers.

### FR-18: Brand / Model-Wise Reports
- **Description:** Inventory intake analytics grouped by phone brand, model, storage, and condition grade.
- **Requirements:**
  - FR-18.1: Filter by Date Range, Brand, Model, Condition Grade.
  - FR-18.2: Metrics: Units Purchased, Total Spend, Min/Avg/Max Purchase Price, % Share of Total Intake.
  - FR-18.3: Export CSV/PDF.
- **Acceptance Criteria:** Totals across all brands equal total device intake for the selected period.

### FR-19: Employee-Wise Reports
- **Description:** Staff procurement productivity and compliance scorecard.
- **Requirements:**
  - FR-19.1: Filter by Date Range, Branch, Employee.
  - FR-19.2: Metrics: Completed Transactions, Pending Approval Count, Voided/Rejected Count, Total Devices Procured, Total Spend Handled, Duplicate IMEI Flags Triggered.
  - FR-19.3: Export CSV/PDF.
- **Acceptance Criteria:** Employees with zero transactions in range can be shown with zeroed metrics; Admins can compare staff performance cleanly.

### FR-20: IMEI Search & Duplicate Detection
- **Description:** Fast hardware traceability and anti-duplication guard.
- **Requirements:**
  - FR-20.1: Global search bar (Admin & Employee) accepting full or partial IMEI-1, IMEI-2, or Serial Number.
  - FR-20.2: Search result displays matching Device Record, Model, Condition, Linked Transaction ID, Purchase Date, Seller (scoped by RBAC), and Challan status.
  - FR-20.3: Duplicate Detection Hook during Purchase Entry: checks against all active (`DRAFT`, `PENDING_APPROVAL`, `COMPLETED`) devices on both `IMEI-1` and `IMEI-2` cross-fields (so an existing `IMEI-2` cannot be re-entered as `IMEI-1`).
  - FR-20.4: Configurable policy: `STRICT_BLOCK` vs. `ALLOW_ADMIN_OVERRIDE` (which logs a high-severity alert and audit event).
- **Acceptance Criteria:** Cross-field IMEI match (`IMEI-1` == existing `IMEI-2`) is caught in $< 300\text{ ms}$ and blocks unapproved completion.

### FR-21: Document Storage
- **Description:** Centralized, secure, organized document repository.
- **Requirements:**
  - FR-21.1: Stores KYC ID scans, Seller Photos, Device Photos, Signatures, Receipt PDFs, Challan PDFs, and Letterhead assets with metadata (`entity_type`, `entity_id`, `mime_type`, `size_bytes`, `sha256_hash`, `uploaded_by`, `created_at`).
  - FR-21.2: Admin Document Vault screen with filters by Document Type, Date, Seller, or Transaction ID.
  - FR-21.3: Authenticated access only; orphaned files prevented via transactional cleanup or garbage collection job.
- **Acceptance Criteria:** Every uploaded file has a DB metadata record, valid checksum, and enforces RBAC on download.

### FR-22: Audit Logs
- **Description:** Tamper-evident chronological activity log.
- **Requirements:**
  - FR-22.1: Automatically record: Login/Logout/Failed Login, Employee CRUD/Role changes, Seller/KYC CRUD & Verification, Transaction Create/Submit/Approve/Reject/Void, Duplicate IMEI Overrides, Challan Create/Dispatch, PII Full-View/Download, Settings/Letterhead changes, Backup/Restore actions.
  - FR-22.2: Each entry stores: `id`, `timestamp`, `actor_user_id`, `actor_role`, `action`, `entity_type`, `entity_id`, `ip_address`, `user_agent`, `before_json`, `after_json`, `reason`.
  - FR-22.3: Read-only in UI and API (no update or delete endpoints exist for audit logs).
  - FR-22.4: Searchable & filterable by date, actor, action, and entity ID, with CSV export.
- **Acceptance Criteria:** Audit logs cannot be modified or deleted through any API endpoint; every critical mutation emits a before/after diff.

### FR-23: Notifications
- **Description:** Real-time operational alerting for Admins and Employees.
- **Requirements:**
  - FR-23.1: Trigger notifications on: New Employee Registration, Purchase Pending Approval, Purchase Approved/Rejected, KYC Rejected/Verified, Duplicate IMEI Attempt, Database Backup Completed/Failed.
  - FR-23.2: Notification bell with unread badge count, mark-as-read, mark-all-read, and deep-link directly to the relevant Transaction/KYC/Employee screen.
- **Acceptance Criteria:** Approving or rejecting a purchase immediately creates an in-app notification for the submitting employee.

### FR-24: Database Backup and Recovery
- **Description:** Business continuity and disaster recovery controls for Super Admin / Admin.
- **Requirements:**
  - FR-24.1: On-demand manual backup trigger generating a timestamped archive (logical DB dump + metadata manifest + SHA-256 checksum).
  - FR-24.2: Configurable automated backup schedule (Daily/Weekly) and retention count.
  - FR-24.3: Download backup archive & inspect backup history (size, checksum, status, triggered_by).
  - FR-24.4: Controlled Restore workflow: upload or select verified backup, verify checksum & schema version compatibility, require explicit re-authentication/confirmation phrase, auto-create safety pre-restore snapshot, restore atomically, and log event.
- **Acceptance Criteria:** Restoring a known-good backup restores all records accurately and fails safely without corruption if an invalid/corrupted archive is uploaded.

### FR-25: Application Settings
- **Description:** System-wide configuration without code deployments.
- **Requirements:**
  - FR-25.1: General Settings (Currency symbol/code, Timezone, Date format, Company Branch list).
  - FR-25.2: Numbering Prefixes (Transaction ID prefix, Delivery Challan prefix).
  - FR-25.3: Procurement Policies (Default Employee Purchase Approval Limit, Minimum Required Device Photos, Mandatory KYC before Purchase Completion toggle, Duplicate IMEI Policy: Block vs. Admin Override).
  - FR-25.4: Terms & Conditions Editor (Versioned legal text).
- **Acceptance Criteria:** Changing minimum photo count or approval threshold immediately enforces the new rule on subsequent mobile app submissions.

---

## 3. Non-Functional Requirements (NFR)

| Category | Requirement ID | Specification |
|---|---|---|
| **Performance** | NFR-01 | Standard API read/search responses (including IMEI lookup) $< 300\text{ ms}$ at p95 under 100k device records. |
| **Performance** | NFR-02 | PDF Receipt generation $< 2.5\text{ s}$ for up to 20 devices; image uploads compressed client-side for 4G field networks. |
| **Security** | NFR-03 | Passwords hashed via Argon2id/bcrypt; RBAC enforced server-side on 100% of endpoints; parameterized SQL queries (zero SQL injection). |
| **Security** | NFR-04 | KYC documents and signatures stored outside public web root, accessible only via authenticated RBAC checks. |
| **Data Integrity** | NFR-05 | Multi-device purchases, IMEI uniqueness constraints, and Transaction ID sequences wrapped in ACID database transactions. |
| **Usability (Mobile)** | NFR-06 | Employee Mobile App fully usable one-handed on 360px–430px viewports with $\ge 44\text{ px}$ tap targets and clear step indicators. |
| **Usability (Desktop)** | NFR-07 | Admin Web Dashboard optimized for 1280px+ screens with keyboard-navigable tables, sticky headers, and responsive tablet fallback. |
| **Reliability** | NFR-08 | Employee purchase wizard preserves in-progress draft state locally/server-side so accidental browser refresh does not lose entered IMEIs or photos. |
| **Testability** | NFR-09 | Unit and integration test suite covering IMEI Luhn validation, duplicate detection, RBAC isolation, transaction totals, and PDF generation. |
| **Maintainability** | NFR-10 | Strict TypeScript typing across frontend/backend, version-controlled DB migrations, OpenAPI/Markdown API documentation. |

---

## 4. Screen-by-Screen Specifications

### 4.1 Employee Mobile App Screens (`M-01` to `M-12`)

| Screen ID | Screen Name | Purpose & Key Elements |
|---|---|---|
| `M-01` | **Employee Login & Register** | Email/Phone + Password login; tab for new employee registration (`PENDING_APPROVAL` notice). |
| `M-02` | **Mobile Home / Dashboard** | Today's personal stats (units bought, value), primary CTA "New Purchase", Quick IMEI Check bar, Pending Drafts/Approvals list, Notification bell. |
| `M-03` | **IMEI Quick Lookup** | Camera scan or type IMEI/Serial to verify if device already exists in MAS Q TRADING database before negotiating price. |
| `M-04` | **Sellers Directory & Registration** | Search existing sellers by phone/name; "+ Register New Seller" form (Individual/Dealer/Business) + KYC upload (ID type, number, front/back photo, live selfie). |
| `M-05` | **Purchase Wizard — Step 1: Seller & Payment** | Select verified/registered seller (or register inline), choose Branch & Payment Mode (`CASH`, `UPI`, `BANK`, etc.), enter remarks. |
| `M-06` | **Purchase Wizard — Step 2: Devices Entry** | List of added devices + "+ Add Device" drawer/modal: Brand/Model/Storage picker, Camera IMEI-1/2 & Serial Scanner, Condition Grade & Functional Checklist, Accessories checkboxes, Mandatory Photo Slots (Camera/Upload), Unit Purchase Price. |
| `M-07` | **Purchase Wizard — Step 3: Review & T&C** | Full summary of seller, all devices, IMEIs, photos count, and grand total; readable Terms & Conditions with mandatory Seller Acceptance checkbox. |
| `M-08` | **Purchase Wizard — Step 4: Digital Signature & Submit** | Full-width landscape-friendly touch signature pad for Seller (+ optional Employee signature), Confirm & Submit CTA $\rightarrow$ generates Receipt PDF. |
| `M-09` | **Purchase Success & Receipt Preview** | Confirmation badge, Transaction ID, Download/Share PDF Receipt button, "Create Delivery Challan" shortcut, "Start New Purchase". |
| `M-10` | **My Purchases History** | Filterable list of employee's own transactions (`DRAFT`, `PENDING_APPROVAL`, `COMPLETED`, `VOIDED`), detail view, PDF receipt re-download. |
| `M-11` | **Delivery Challans (Field)** | View assigned challans or create pickup challan for completed bulk dealer purchases; download Challan PDF. |
| `M-12` | **Profile & Notifications** | Employee info, assigned purchase limit, unread/read alerts, change password, logout. |

### 4.2 Admin Web Dashboard Screens (`A-01` to `A-15`)

| Screen ID | Screen Name | Purpose & Key Elements |
|---|---|---|
| `A-01` | **Admin Login** | Dedicated secure sign-in with role validation (`SUPER_ADMIN` / `ADMIN` / `SUPERVISOR`). |
| `A-02` | **Executive Overview** | KPI cards (Today/Month Spend, Devices Purchased, Pending Approvals, Pending KYC, Duplicate Alerts), 30-day intake trend chart, Recent Transactions & Action Queue. |
| `A-03` | **Purchase Transactions Console** | Searchable, filterable master table (ID, Date, Seller, Employee, Device Count, Total, Payment, Status). Detail drawer/page with full device breakdown, photo gallery lightbox, KYC link, signature preview, Approve/Reject/Void actions, Download Receipt PDF. |
| `A-04` | **Delivery Challans Manager** | Create Delivery Challan from purchased devices/transactions, update status (`DISPATCHED`/`RECEIVED`/`CANCELLED`), track carrier/vehicle, export Challan PDF. |
| `A-05` | **Sellers & KYC Verification Queue** | Tabs for All Sellers vs. Pending KYC Review; side-by-side ID document viewer vs. seller photo; Approve/Reject KYC with reason; Block/Unblock seller; full seller ledger. |
| `A-06` | **Employee Management** | Approve pending registrations, create staff, edit role/branch/purchase limits, suspend/reactivate, reset passwords. |
| `A-07` | **Brand, Model & Condition Catalog** | Manage Brands, Models, RAM/Storage variants, reference buy prices, Condition Grades, and Functional Checklist items. |
| `A-08` | **IMEI Registry & Duplicate Alerts** | Instant search across all IMEI-1/2/Serials; view full device lifecycle (Purchase $\rightarrow$ Challan); review flagged duplicate override attempts. |
| `A-09` | **Reports Center** | Tabbed analytical workspace for: (1) Daily Purchase Report, (2) Party-Wise Report, (3) Brand/Model-Wise Report, (4) Employee-Wise Report; unified date/branch filters + CSV/PDF export. |
| `A-10` | **Document Storage Vault** | Centralized media/PDF explorer filtered by Type (KYC, Device Photo, Signature, Receipt PDF, Challan PDF), Seller, or Transaction ID. |
| `A-11` | **Company Letterhead Configurator** | Upload Logo & Stamp, edit legal address/tax ID/footer, live WYSIWYG A4 PDF header/footer preview. |
| `A-12` | **Application Settings & T&C** | Currency, ID prefixes, approval limits, min photo count, KYC enforcement mode, duplicate IMEI policy, Versioned T&C editor. |
| `A-13` | **Audit Log Viewer** | Immutable filterable log of all security and data events with JSON diff modal (`before` vs. `after`). |
| `A-14` | **Backup & Recovery Console** | Trigger manual backup, configure schedule, view/download backups with checksum verification, execute guarded restore. |
| `A-15` | **Admin Notifications** | Filterable inbox of operational alerts with direct navigation links. |
