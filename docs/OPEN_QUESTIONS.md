# MAS Q TRADING — Open Questions & Client Confirmation Checklist

**Document ID:** MQT-DOC-006  
**Version:** 1.0  
**Status:** Requires Client Review Prior to Phase 2 Implementation  

> Per development rules, ambiguous business rules are documented here rather than invented silently. Each item below lists **why it matters** and a **recommended default** we can adopt if you want us to proceed immediately.

---

## 1. Jurisdiction, Currency & KYC Compliance

| Q-ID | Question | Why It Matters | Recommended Default |
|---|---|---|---|
| **OQ-01** | **Which country/jurisdiction does MAS Q TRADING operate in, and what is the primary currency?** (e.g., India / INR `₹`, UAE / AED, USA / USD `$`) | Determines currency formatting, amount-in-words on PDF receipts, tax label (`GST` vs. `VAT`/`TRN`), and default ID document types. | Make Currency Symbol/Code, Tax Label, and Phone Country Code configurable in **Application Settings** (default: `INR ₹` or `AED` upon your confirmation). |
| **OQ-02** | **Which government ID types are mandatory for Individual sellers vs. Dealer/Business sellers?** (e.g., Aadhaar/PAN/Driving License vs. Emirates ID/Passport vs. Trade License/GST) | Controls dropdown options, ID format regex validation, and legal masking rules (e.g., Aadhaar masking compliance). | Support configurable ID Types list in Settings (`National ID`, `Passport`, `Driver's License`, `Trade License / Tax ID`). |
| **OQ-03** | **Can an Employee finalize a purchase immediately while KYC is `PENDING_REVIEW`, or must an Admin approve KYC BEFORE payout/completion?** | Directly affects field speed vs. compliance strictness. | Configurable toggle (`FLEXIBLE_KYC` default: Employee can complete within limit while KYC queues for Admin review; `STRICT_KYC` mode available in Settings). |

---

## 2. Financial & Approval Rules

| Q-ID | Question | Why It Matters | Recommended Default |
|---|---|---|---|
| **OQ-04** | **What is the default single-transaction approval limit for a standard Field Employee, and which payment methods are permitted?** | Purchases above the threshold route to `PENDING_APPROVAL` instead of immediate `COMPLETED`. Also some jurisdictions cap cash payouts (e.g., ₹10,000 / ₹20,000 cash limit). | Per-employee `max_purchase_limit` (default `50,000`) + configurable `max_cash_payout_limit` warning/block in Settings. Supported modes: `Cash`, `UPI`, `Bank Transfer`, `Cheque`. |
| **OQ-05** | **Do purchases involve tax/GST calculations (e.g., Reverse Charge / Margin Scheme) or is the agreed device price an all-inclusive net payout?** | Impacts Purchase Receipt table columns and accounting report totals. | Default to **Net Agreed Purchase Price** per device (all-inclusive), with optional Tax/Invoice Reference field for registered B2B Dealers. |
| **OQ-06** | **Should Employees see guide/reference buyback prices for models, and should they be allowed to override them?** | Prevents overpaying in the field while keeping negotiation flexibility. | Show optional Admin-configured reference price range by Grade as guidance only (non-blocking). |

---

## 3. IMEI, Catalog & Device Rules

| Q-ID | Question | Why It Matters | Recommended Default |
|---|---|---|---|
| **OQ-07** | **If a phone previously purchased by MAS Q TRADING is resold and comes back months later (buyback-resale-buyback), should duplicate IMEI entry be strictly blocked or allowed via Admin Override?** | Determines whether `devices.imei1` has an absolute DB `UNIQUE` constraint on `COMPLETED` rows or a partial/override-aware rule. | **Hard block for Employees**; configurable **Admin Override** option requiring mandatory justification reason & audit log entry. |
| **OQ-08** | **How should devices with unreadable/damaged IMEIs, non-cellular Wi-Fi tablets, or single-SIM vs. dual-SIM phones be handled?** | Prevents field buyers from getting stuck on Luhn validation for legitimate exceptions. | `IMEI-1` mandatory with Luhn check for phones; `IMEI-2` optional; allow "Serial-Only / Damaged IMEI Exception" checkbox (routes to Admin review if enabled). |
| **OQ-09** | **If an employee encounters a brand/model not yet in the Admin catalog, should they be blocked until Admin adds it, or allowed to submit a temporary "Unlisted Model" for Admin cleanup?** | Balances catalog cleanliness against field speed. | Enforce Master Catalog selection, with an optional **"Request / Unlisted Model"** fallback flag configurable in Settings. |

---

## 4. Delivery Challan & Operational Workflows

| Q-ID | Question | Why It Matters | Recommended Default |
|---|---|---|---|
| **OQ-10** | **When is a Delivery Challan generated in your workflow?** (A) Handed to/signed by a Dealer during bulk pickup, (B) Internal transfer from Branch/Employee to Main Warehouse, or (C) Both? | Shapes the "From/To" fields and signature blocks on the Delivery Challan PDF. | Support **Purpose** selector (`DEALER_PICKUP`, `BRANCH_TO_WAREHOUSE`, `TRANSIT_HANDOVER`) accommodating both external party and internal branch transfers. |
| **OQ-11** | **Can regular Field Employees generate Delivery Challans, or only Supervisors and Admins?** | Defines RBAC permissions for `MOD-14`. | Allowed for `SUPER_ADMIN`, `ADMIN`, and `SUPERVISOR`; configurable permission toggle for `EMPLOYEE`. |

---

## 5. Architecture, Deployment & Offline Capabilities

| Q-ID | Question | Why It Matters | Recommended Default |
|---|---|---|---|
| **OQ-12** | **How should Employee Mobile App be delivered initially?** (A) Installable Mobile-First Web App / PWA accessible in mobile browsers & installable to Home Screen, or (B) Separate native React Native / Flutter binary? | PWA shares the single codebase/backend cleanly in web/cloud environments and supports camera barcode scanning & signature pad immediately. | Build as a **Mobile-First Responsive PWA (`/mobile`)** alongside **Admin Web Dashboard (`/admin`)** on one unified React + Express + PostgreSQL/SQLite stack. |
| **OQ-13** | **Do field employees frequently operate in zero-internet zones requiring full offline queueing, or is standard 4G/5G connectivity available with draft auto-save?** | Full offline sync with binary photos requires IndexedDB queue + conflict resolution. | Implement **local draft auto-save** (resilient to page reloads/brief drops) + online submission in Phase 1–6; full offline sync queue can be added if needed. |
| **OQ-14** | **Should we provision a hosted PostgreSQL database (Cloud SQL) for production persistence, and is the `AUDITOR` (read-only) role needed in addition to Admin & Employee?** | Establishes the DB engine before Phase 2 schema design and finalizes RBAC roles. | Provision **Cloud SQL (PostgreSQL)** with Drizzle ORM migrations (or confirm preferred DB), and include `SUPER_ADMIN`, `ADMIN`, `SUPERVISOR`, `EMPLOYEE`, and optional `AUDITOR`. |
| **OQ-15** | **Do you have official legal Terms & Conditions text ready for MAS Q TRADING, or should we provide a standard used-mobile purchase & non-stolen indemnity template editable in Settings?** | Required for `MOD-11` and Purchase Receipt PDFs. | Ship with a clean, editable **Default Used Mobile Purchase & Ownership Indemnity T&C v1.0** configurable by Admin in Settings. |
