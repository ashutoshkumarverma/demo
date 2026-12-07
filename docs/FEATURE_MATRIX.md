# MAS Q TRADING — Feature Matrix & Traceability

**Document ID:** MQT-DOC-005  
**Version:** 1.0  
**Status:** Draft — Pending Client Approval  

---

## 1. End-to-End Module Feature Matrix

| Module ID | Module Name | Employee Mobile App | Admin Web Dashboard | Core Backend Entities / APIs | Priority | Measurable Acceptance Criterion |
|---|---|---|---|---|---|---|
| **MOD-01** | Secure Login & Registration | Login, Self-Register (`PENDING`), Change Password | Login, Session Mgmt, Reset User Passwords | `users`, `sessions` / `/api/auth/*` | P0 | Invalid creds blocked; 5 fails trigger lockout; pending accounts rejected with `403`. |
| **MOD-02** | Employee Management | View own profile, branch & limit | Full CRUD, Approve pending staff, Suspend/Activate, Set limits | `users`, `branches` / `/api/employees/*` | P0 | Suspending employee revokes active token within 1 request; limits enforced on purchase submit. |
| **MOD-03** | Seller / Party Registration | Quick search, Register Individual/Dealer/Business | Full directory, Edit, Block/Blacklist, Purchase ledger | `sellers` / `/api/sellers/*` | P0 | Phone duplicate check warns user; blocked sellers cannot complete any purchase. |
| **MOD-04** | Identity Verification & KYC | Capture ID type, number, front/back & live selfie | Side-by-side KYC review queue, Approve/Reject with reason | `seller_kyc_records`, `documents` / `/api/kyc/*` | P0 | ID numbers masked in lists; unmasked view creates audit event; rejected KYC notifies employee. |
| **MOD-05** | Brand & Model Management | Searchable Brand/Model/Storage selectors | CRUD Brands, Models, RAM/Storage variants, Archive | `brands`, `models` / `/api/catalog/*` | P0 | Archived models hidden from new forms while preserving historical transactions intact. |
| **MOD-06** | Device Condition & Specs | Grade selector, functional checklist, accessories | Manage Condition Grades & Checklist definitions | `condition_grades`, `device_conditions` / `/api/catalog/conditions` | P0 | Device entry validates required grade and mandatory lock-clearance checklist items. |
| **MOD-07** | IMEI & Serial Scanning | Camera barcode scanner + manual entry + live check | View/filter IMEIs, configure override policy | `devices` / `/api/imei/check` | P0 | 15-digit Luhn validation passes/fails accurately; camera scan populates field $< 1\text{ s}$. |
| **MOD-08** | Product Photograph Capture | Camera/upload per slot, compression, preview/retake | Lightbox high-res photo inspection per device | `device_photos`, `documents` / `/api/documents/upload` | P0 | Submission blocked if photo count $<$ configured minimum (default 2). |
| **MOD-09** | Purchase Transactions | 4-step wizard, Save Draft, Submit, View own history | All transactions table, Approve/Reject/Void, Detail view | `purchase_transactions` / `/api/purchases/*` | P0 | Unique sequential `MQT-PUR-...` ID generated atomically; completed txns are immutable. |
| **MOD-10** | Multi-Device Purchases | Add/edit/clone/remove $N$ devices in 1 transaction | Inspect itemized devices & per-unit costs | `purchase_transactions` (1) $\rightarrow$ `devices` (N) | P0 | Transaction total always equals exact sum of unit prices; intra-txn duplicate IMEI blocked. |
| **MOD-11** | Terms & Conditions Acceptance | View active T&C, mandatory seller checkbox | Versioned T&C editor & history | `terms_versions`, `purchase_transactions.tc_snapshot` | P0 | Cannot submit without acceptance; historical receipts retain exact T&C version signed. |
| **MOD-12** | Digital Signature Workflow | Touch/stylus signature canvas (Clear/Undo/Save) | View captured signature on txn & PDF | `documents` (`SIGNATURE`), `purchase_transactions.signature_doc_id` | P0 | Blank canvas rejected; saved PNG embeds cleanly on Purchase Receipt PDF. |
| **MOD-13** | Purchase Receipt PDF | Download/Share PDF receipt after completion & later | Download/Reprint any Purchase Receipt PDF | `/api/purchases/:id/receipt.pdf` | P0 | PDF renders letterhead, seller, all itemized devices/IMEIs, T&C, signature, QR code $< 2.5\text{ s}$. |
| **MOD-14** | Delivery Challan Generation | View assigned challans, optional dealer pickup challan | Create from txns/devices, Dispatch, Receive, PDF | `delivery_challans`, `delivery_challan_items` / `/api/challans/*` | P0 | Prevents same device on 2 active challans; generates branded `MQT-DC-...` PDF. |
| **MOD-15** | Company Letterhead Config | Indirect (embedded in mobile-downloaded PDFs) | Upload Logo/Stamp, edit address/tax/footer, live preview | `company_letterhead` / `/api/settings/letterhead` | P1 | Saved letterhead changes immediately reflect in newly generated Receipts & Challans. |
| **MOD-16** | Daily Purchase Reports | Today's personal summary card on mobile home | Date-range KPIs, trend chart, drill-down, CSV/PDF export | `/api/reports/daily` | P1 | Totals match SQL `SUM` of `COMPLETED` transactions (excluding `VOIDED`/`DRAFT`). |
| **MOD-17** | Party-Wise Reports | View seller summary (permitted scope) | Filter by seller type/KYC/date, totals, CSV/PDF export | `/api/reports/party-wise` | P1 | Accurately aggregates units & spend per seller across single & multi-device txns. |
| **MOD-18** | Brand / Model-Wise Reports | — (Admin analytics) | Units, spend, min/avg/max price by brand/model/grade | `/api/reports/brand-model` | P1 | Sum of brand totals equals overall device intake for same filter window. |
| **MOD-19** | Employee-Wise Reports | Personal stats summary | Staff comparison: txns, devices, spend, flagged/voids | `/api/reports/employee-wise` | P1 | Displays active/inactive staff accurately with CSV/PDF export. |
| **MOD-20** | IMEI Search & Duplicate Check | Quick scan/search check before buying | Full IMEI registry, history timeline, duplicate alerts | `/api/imei/search`, `/api/imei/check` | P0 | Cross-checks `IMEI-1` & `IMEI-2` across all active records in $< 300\text{ ms}$. |
| **MOD-21** | Document Storage | Upload KYC/photos/signatures; view own txn PDFs | Document Vault browser with type/date/txn filters | `documents` / `/api/documents/*` | P0 | SHA-256 stored; zero unauthenticated public file access. |
| **MOD-22** | Audit Logs | Automatic server-side capture of mobile actions | Read-only filterable audit table + JSON diff + CSV export | `audit_logs` / `/api/audit-logs` | P0 | Every sensitive read/write logged; update/delete endpoints do not exist. |
| **MOD-23** | Notifications | Bell badge + list (Approvals, KYC rejections) | Bell badge + inbox (Pending approvals, Duplicate alerts) | `notifications` / `/api/notifications/*` | P1 | State transitions emit real-time DB notifications with working deep-links. |
| **MOD-24** | DB Backup & Recovery | — (Super Admin / Admin only) | Manual/scheduled backup, download, checksum verify, restore | `system_backups` / `/api/backups/*` | P1 | Backup archive passes integrity check; restore recovers exact DB snapshot safely. |
| **MOD-25** | Application Settings | Consumes enforced policies dynamically | Currency, prefixes, limits, photo mins, KYC/IMEI policies | `app_settings` / `/api/settings/*` | P1 | Policy updates take effect immediately on next API request without server restart. |
