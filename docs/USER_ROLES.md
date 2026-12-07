# MAS Q TRADING — User Roles & RBAC Permission Matrix

**Document ID:** MQT-DOC-004  
**Version:** 1.0  
**Status:** Draft — Pending Client Approval  

---

## 1. Role Hierarchy & Definitions

| Role Code | Display Name | Primary Interface | Description |
|---|---|---|---|
| `SUPER_ADMIN` | **Super Admin (Owner)** | Admin Web Dashboard | Full unrestricted authority across all branches, approvals, settings, audit logs, user role elevation, and database backup/recovery. |
| `ADMIN` | **Operations Admin** | Admin Web Dashboard | Manages daily operations, employee onboarding, seller KYC verification, high-value purchase approvals, catalog, challans, letterhead, and reports. Cannot perform destructive DB restores or modify Super Admin accounts. |
| `SUPERVISOR` | **Branch Supervisor / Senior Buyer** | Mobile App + Limited Admin | Field procurement lead with higher single-transaction limit; can create Delivery Challans and view branch-level transactions/sellers. |
| `EMPLOYEE` | **Field Purchase Executive** | Employee Mobile App | Standard field buyer; registers sellers, captures KYC, scans IMEIs, photographs devices, creates purchases within assigned limit, and retrieves receipts for own/branch-permitted records. |
| `AUDITOR` | **Accounts / Compliance Auditor** *(Proposed)* | Admin Web Dashboard (Read-Only) | Read-only access to completed transactions, receipts, challans, reports, and audit logs for accounting/tax reconciliation. *(Flagged in `OPEN_QUESTIONS.md`)* |

---

## 2. Granular Permission Matrix

**Legend:** `ALL` = All company records | `BRANCH` = Assigned branch only | `OWN` = Created by self only | `YES` = Permitted | `NO` = Denied (HTTP `403 Forbidden`)

| Module / Capability | Action | `SUPER_ADMIN` | `ADMIN` | `SUPERVISOR` | `EMPLOYEE` | `AUDITOR` *(Proposed)* |
|---|---|---|---|---|---|---|
| **Auth & Profile** | Login / Logout / Own Password Change | YES | YES | YES | YES | YES |
| **Employee Mgmt** | View Employees | ALL | ALL | BRANCH | NO | ALL (Read) |
| | Create / Approve / Edit / Suspend Employees | YES | YES *(Non-Super)* | NO | NO | NO |
| | Change Role to `SUPER_ADMIN` / `ADMIN` | YES | NO | NO | NO | NO |
| **Seller / Party** | Search & View Sellers | ALL | ALL | ALL | ALL *(Limited PII)* | ALL |
| | Register / Edit Basic Seller Info | YES | YES | YES | YES *(Create / Edit Unverified)* | NO |
| | Block / Blacklist Seller | YES | YES | NO | NO | NO |
| **KYC Verification** | Capture & Upload KYC Docs / Selfie | YES | YES | YES | YES | NO |
| | View Masked ID Number | YES | YES | YES | YES | YES |
| | View Unmasked ID & Download Raw KYC Docs | YES *(Logged)* | YES *(Logged)* | NO | Own Pending Only | YES *(Logged)* |
| | Approve / Reject KYC | YES | YES | NO | NO | NO |
| **Catalog (Brand/Model/Cond.)** | View Active Catalog | YES | YES | YES | YES | YES |
| | Create / Edit / Archive Brands, Models, Grades | YES | YES | NO | NO | NO |
| **IMEI Lookup** | Check IMEI Availability / Duplicate Status | YES | YES | YES | YES *(Status Only)* | YES |
| | View Full Historical Transaction of Matched IMEI | ALL | ALL | BRANCH | OWN ONLY | ALL |
| | Override Duplicate IMEI Block | YES *(Logged)* | YES *(Logged)* | NO | NO | NO |
| **Purchase Transactions** | Create Draft & Submit Purchase | YES | YES | YES | YES | NO |
| | View Purchase Transactions | ALL | ALL | BRANCH | OWN | ALL |
| | Edit `DRAFT` Transaction | ALL | ALL | OWN / BRANCH | OWN | NO |
| | Approve / Reject `PENDING_APPROVAL` Purchase | YES | YES | NO | NO | NO |
| | Void `COMPLETED` Purchase (with reason) | YES | YES | NO | NO | NO |
| | Download Purchase Receipt PDF | ALL | ALL | BRANCH | OWN | ALL |
| **Delivery Challans** | View Delivery Challans | ALL | ALL | BRANCH | OWN / ASSIGNED | ALL |
| | Create & Dispatch Delivery Challan | YES | YES | YES | Configurable | NO |
| | Mark Challan `RECEIVED` / `CANCELLED` | YES | YES | YES | NO | NO |
| **Reports Center** | Daily / Party / Brand / Employee Reports | ALL | ALL | BRANCH (Limited) | OWN STATS ONLY | ALL |
| | Export CSV / PDF Reports | YES | YES | NO | NO | YES |
| **Document Storage** | Browse & Download Document Vault | ALL | ALL | BRANCH | OWN TXN DOCS | ALL |
| **Letterhead & Settings** | View Letterhead / T&C / Settings | YES | YES | Read T&C | Read T&C | Read Only |
| | Edit Letterhead / T&C / App Policies | YES | YES | NO | NO | NO |
| **Audit Logs** | View & Export Immutable Audit Logs | YES | YES | NO | NO | YES |
| | Edit / Delete Audit Logs | **NEVER** | **NEVER** | **NEVER** | **NEVER** | **NEVER** |
| **Notifications** | View Own Role/User Notifications | YES | YES | YES | YES | YES |
| **Backup & Recovery** | Trigger Manual Backup & Download | YES | YES | NO | NO | NO |
| | Execute Database Restore | YES | NO | NO | NO | NO |

---

## 3. Row-Level Data Isolation & Security Rules

1. **Server-Side Enforcement Only:** UI hiding of buttons/routes is purely ergonomic. Every Express API controller must verify `req.user.role`, `req.user.status === 'ACTIVE'`, and record ownership (`created_by_user_id` or `branch_id`) before returning or mutating data.
2. **Employee Record Scoping:**
   - When an `EMPLOYEE` queries `GET /api/purchases`, the backend forces `WHERE created_by = req.user.id` regardless of query parameters.
   - When an `EMPLOYEE` queries `GET /api/imei/check`, if the IMEI belongs to another employee's transaction, the API returns `{ exists: true, status: "DUPLICATE_FOUND", restricted: true, matchedTransactionId: "MQT-...", matchedDate: "..." }` **without leaking** the other seller's PII or purchase price.
3. **PII Redaction Middleware:**
   - For `EMPLOYEE` and `SUPERVISOR` roles, seller `id_number` is always masked (e.g., `****1234`) in API list responses, and `bank_account_number` is masked once saved.
4. **Privilege Escalation Prevention:**
   - Self-registration endpoint strictly forces `role = 'EMPLOYEE'` and `status = 'PENDING_APPROVAL'`, ignoring any `role` or `status` fields sent in request JSON.
