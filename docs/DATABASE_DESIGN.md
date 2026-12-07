# MAS Q TRADING — Complete Database Design (PostgreSQL & Prisma)

**Document ID:** MQT-DOC-012  
**Version:** 1.0  
**Status:** Phase 03 — Schema, Migrations & Relationship Verification  

---

## 1. Design Principles & Critical Safeguards

1. **28 Normalized Relational Tables:** Covers RBAC, Seller & Party separation, Privacy-Safe KYC + Explicit Consents, Device Catalog, Independent Device & Multi-IMEI Tracking, Atomic Multi-Device Purchases, Status History, Versioned Terms & Signatures, Receipts & Delivery Challans, Templates, Settings, Audit Logs, Notifications, and File Metadata.
2. **Privacy-Preserving Identity Verification (No Plaintext Aadhaar):**
   - `seller_verifications` **never** stores Aadhaar or full government ID numbers as searchable plaintext.
   - It stores `verificationProvider` (e.g., `DIGILOCKER`, `APPROVED_KYC_PARTNER`, `MANUAL_REDACTED`), `providerReferenceId`, `maskedIdentifier` (last 4 digits only, e.g., `XXXX-XXXX-4821`), and links strictly to `verification_consents` recording seller consent timestamp, purpose, and consent text version.
3. **Business-Scoped IMEI Duplicate Detection (No Global Uniqueness Assumption):**
   - `device_imeis.imeiNumber` is **indexed** (`idx_device_imeis_imei_status`), **NOT** globally unique across all rows.
   - Business logic distinguishes:
     - `CLEAR` — Never recorded in MAS Q TRADING database.
     - `ACTIVE_DUPLICATE` — Linked to an active (`DRAFT`, `PENDING_APPROVAL`, `COMPLETED`) purchase item.
     - `HISTORICAL_VOIDED` — Previously linked only to `VOIDED` or `REJECTED` purchases.
     - `LEGITIMATE_MULTI_RECORD` — Legitimate re-purchase / buyback-resale cycle flagged with `isRepurchaseOverride = true` and Admin approval reference.
4. **Monetary Precision & Timezone-Aware Timestamps:**
   - All financial amounts (`unitPrice`, `subtotalAmount`, `taxAmount`, `totalAmount`, `maxPurchaseLimit`, `referencePrice`) use `Decimal` (`DECIMAL(14,2)` in PostgreSQL).
   - All timestamps use `DateTime` (`TIMESTAMPTZ(3)` in PostgreSQL, UTC ISO-8601).
5. **Soft Deletion vs. Immutable Audit Records:**
   - Master & operational tables (`users`, `roles`, `sellers`, `parties`, `brands`, `device_models`, `devices`, `delivery_challans`, `document_templates`, `file_metadata`) support `deletedAt` soft deletion.
   - Legal & compliance ledgers (`audit_logs`, `purchase_status_history`, `terms_acceptances`, `verification_consents`, `purchase_receipts`) are **append-only** and never soft-deleted.

---

## 2. Entity-Relationship (ER) Diagram

```
[roles] <--- [user_roles] ---> [users]
   |                              |
   v                              +---(createdBy)--> [purchases] <---(sellerId)--- [sellers] <---(partyId)--- [parties]
[role_permissions / permissions]  |                      |                            |
                                  |                      |                            +---> [seller_addresses]
                                  |                      |                            +---> [seller_verifications] ---> [verification_consents]
                                  |                      |
                                  |                      +---> [purchase_items] ---> [devices] ---> [device_imeis]
                                  |                      |                              |       \-> [device_images] ---> [file_metadata]
                                  |                      |                              +---> [brands] & [device_models]
                                  |                      +---> [purchase_status_history]
                                  |                      +---> [terms_acceptances] ---> [terms_versions]
                                  |                      +---> [digital_signatures] ---> [file_metadata]
                                  |                      +---> [purchase_receipts] ---> [file_metadata] & [document_templates]
                                  |
                                  +---(createdBy)--> [delivery_challans] ---> [challan_items] ---> [devices]
                                  +---> [audit_logs]
                                  +---> [notifications]
```

---

## 3. Complete Data Dictionary (All 28 Core Entities)

| # | Table Name | Purpose | Key Unique Constraints & FKs |
|---|---|---|---|
| 1 | `users` | Employees, Supervisors, Admins | `email` (unique), `employeeCode` (unique), `phone` (unique) |
| 2 | `roles` | RBAC roles (`SUPER_ADMIN`, `ADMIN`, `SUPERVISOR`, `EMPLOYEE`, `AUDITOR`) | `code` (unique) |
| 3 | `permissions` | Granular capability codes (`purchases:create`, `kyc:verify`, etc.) | `code` (unique) |
| 4 | `user_roles` | Join table assigning roles to users + permission mapping (`role_permissions`) | `(userId, roleId)` unique; FK `userId`, `roleId` |
| 5 | `parties` | Legal counterparty ledger (Individual / Dealer / Business) for Party-wise reports | `partyCode` (unique), `primaryPhone` |
| 6 | `sellers` | Individual/representative seller records linked to KYC & purchases | `sellerCode` (unique), `primaryPhone` (unique), FK `partyId` |
| 7 | `seller_addresses` | Residential / business / pickup addresses for a seller | FK `sellerId` |
| 8 | `seller_verifications` | Privacy-safe KYC verification record (NO plaintext Aadhaar; provider ref + masked last-4 only) | `verificationRef` (unique), FK `sellerId`, `verifiedByUserId` |
| 9 | `verification_consents` | Explicit recorded seller consent for identity verification | `consentRef` (unique), FK `sellerId`, `verificationId` |
| 10 | `brands` | Mobile phone manufacturers (`Apple`, `Samsung`, `OnePlus`, etc.) | `name` (unique), `slug` (unique) |
| 11 | `device_models` | Specific phone models & variants under a brand | `(brandId, name, storageSpec)` unique; FK `brandId` |
| 12 | `devices` | Independently identifiable physical phone unit | `deviceCode` (unique), FK `brandId`, `modelId` |
| 13 | `device_imeis` | 1..N IMEI records per device (`IMEI-1`, `IMEI-2`) with business duplicate classification | `(deviceId, slotIndex)` unique; indexed `imeiNumber` (NOT globally unique!) |
| 14 | `device_images` | Tagged visual inspection photos (`FRONT_SCREEN`, `BACK_PANEL`, `IMEI_SCREEN`, etc.) | FK `deviceId`, `fileId` |
| 15 | `purchases` | Purchase transaction header (`MQT-PUR-YYYYMMDD-XXXX`) | `transactionNumber` (unique), FK `sellerId`, `partyId`, `createdByUserId`, `approvedByUserId` |
| 16 | `purchase_items` | Line items linking a Purchase (`1`) to Devices (`N`) with monetary prices | `(purchaseId, deviceId)` unique, `deviceId` (unique per active purchase item) |
| 17 | `purchase_status_history` | Immutable audit trail of every status change on a purchase | FK `purchaseId`, `changedByUserId` |
| 18 | `terms_versions` | Versioned legal T&C text & SHA-256 content hash | `versionCode` (unique) |
| 19 | `terms_acceptances` | Per-purchase seller acceptance bound to exact `termsVersionId` | `purchaseId` (unique), FK `purchaseId`, `sellerId`, `termsVersionId` |
| 20 | `digital_signatures` | Captured seller/employee digital signatures bound to purchase & file | `signatureRef` (unique), FK `purchaseId`, `fileId` |
| 21 | `purchase_receipts` | Generated official PDF receipt metadata & version | `receiptNumber` (unique), FK `purchaseId`, `fileId`, `templateId` |
| 22 | `delivery_challans` | Dispatch/transit handover header (`MQT-DC-YYYYMMDD-XXXX`) | `challanNumber` (unique), FK `createdByUserId`, `partyId`, `fileId` |
| 23 | `challan_items` | Devices included in a delivery challan | `(challanId, deviceId)` unique; FK `challanId`, `deviceId` |
| 24 | `document_templates` | Letterhead & PDF layout templates for Receipts & Challans | `templateCode` (unique), FK `logoFileId`, `stampFileId` |
| 25 | `company_settings` | Key-value / structured application & letterhead configuration | `settingKey` (unique) |
| 26 | `audit_logs` | Immutable security & data mutation log (`beforeJson`, `afterJson`) | Indexed by `(entityType, entityId)`, `actorUserId`, `createdAt` |
| 27 | `notifications` | In-app & FCM push notification records | FK `recipientUserId`, indexed by `(recipientUserId, isRead)` |
| 28 | `file_metadata` | Central registry of all uploaded images, signatures, and PDFs | `referenceNumber` (unique), `storageKey` (unique), `sha256Checksum` |

*(Plus `role_permissions` join table linking `roles` and `permissions` cleanly in 3NF.)*

---

## 4. Index Strategy

| Index Target | Columns | Purpose |
|---|---|---|
| IMEI Duplicate Engine | `device_imeis(imeiNumber, recordStatus)` | Sub-50ms duplicate detection distinguishing active vs. historical vs. override records |
| Purchase Lookup | `purchases(transactionNumber)`, `purchases(createdByUserId, purchasedAt)` | Instant receipt lookup and employee-scoped history queries |
| Daily / Party / Brand Reports | `purchases(status, purchasedAt)`, `purchases(partyId, status)`, `devices(brandId, modelId)` | Fast report aggregations without full table scans |
| Seller Quick Search | `sellers(primaryPhone)`, `sellers(fullName)` | Immediate walk-in seller lookup in mobile app |
| Audit & Notifications | `audit_logs(entityType, entityId, createdAt)`, `notifications(recipientUserId, isRead, createdAt)` | Fast compliance filtering & unread notification bell counts |

---

## 5. Data Retention & Deletion Strategy

1. **Active Retention:** Purchase transactions, receipts, delivery challans, device IMEIs, and KYC verification references retained for a minimum of **7 years** (configurable per tax/local statutory requirement).
2. **PII Minimization & Erasure:**
   - Raw KYC document images may be purged or archived after statutory verification retention windows via scheduled retention jobs while retaining `verificationRef`, `providerReferenceId`, `maskedIdentifier`, and `verification_consents` hash for legal non-repudiation.
   - Master records (`sellers`, `users`, `brands`, `models`) use soft-deletion (`deletedAt`) so historical purchase receipts and audit trails never suffer broken foreign keys (`ON DELETE RESTRICT` on financial/legal FKs).
3. **Immutable Ledgers:** `audit_logs`, `purchase_status_history`, and `terms_acceptances` forbid `DELETE`/`UPDATE` at the service layer.
