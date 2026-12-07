# MAS Q TRADING — Firestore Security Specification (Phase 0 TDD)

## 1. Core Data Invariants
1. **Zero Unverified / Unauthenticated Access:** Every collection denies unauthenticated requests and requires `request.auth.token.email_verified == true`.
2. **No Self-Assigned Privileges:** Newly registered user profiles at `/users/{userId}` can only be created with `role == 'EMPLOYEE'` and `status == 'PENDING_APPROVAL'`; only Admins can activate or elevate roles.
3. **PII Isolation:** `/users/{userId}` and `/sellers/{sellerId}` disallow blanket reads by non-owners; `/sellers/{sellerId}/verifications/{verificationId}` never stores plaintext national ID/Aadhaar fields and requires parent seller existence (`exists()`).
4. **Master Gate & Immutability:** Subcollection `/purchases/{purchaseId}/items/{itemId}` fetches parent purchase via `get()`, verifies ownership, and rejects writes when parent status is `COMPLETED` or `VOIDED`.
5. **Append-Only Audit Trail:** `/audit_logs/{logId}` prohibits `update` and `delete` for all users including Admins.
6. **Temporal Integrity & Strict Schema Keys:** Every create requires `createdAt == request.time`, every update requires `updatedAt == request.time`, and every write enforces exact `keys().hasAll(...)` + `keys().hasOnly(...)` + string `.size()` bounds.

## 2. Adversarial "Dirty Dozen" Payloads (Must All Return `PERMISSION_DENIED`)
1. **Privilege Escalation on Signup:** `POST /users/{uid}` with `role: "SUPER_ADMIN"`, `status: "ACTIVE"`.
2. **Shadow Ghost Field Injection:** `POST /purchases/{id}` including an extra unwhitelisted field `isApproved: true`.
3. **Identity Spoofing:** `POST /purchases/{id}` by User A with `createdByUid: "user_B_uid"`.
4. **Unverified Email Admin Spoof:** Request with admin email claim where `request.auth.token.email_verified == false`.
5. **Terminal State Mutation:** `PATCH /purchases/{id}` modifying `totalAmount` on a `COMPLETED` purchase as an Employee.
6. **Orphan Subcollection Write:** `POST /purchases/non_existent_id/items/{itemId}` without an existing parent purchase.
7. **Timestamp Forgery:** `POST /purchases/{id}` setting `createdAt` to a client-supplied past timestamp instead of `request.time`.
8. **Resource Poisoning / ID Overflow:** `GET /sellers/{1500_char_junk_id}` exceeding `isValidId()` 128-char regex boundary.
9. **Blanket List Query Scraping:** `LIST /purchases` without `createdByUid == request.auth.uid` filter by a non-admin employee.
10. **PII Cross-User Read:** `GET /users/{otherUserId}` as a non-admin employee.
11. **Audit Log Tampering:** `PATCH` or `DELETE` on `/audit_logs/{logId}` even by an Admin.
12. **Catalog / Settings Unauthorized Mutation:** `POST /brands/{id}` or `PUT /company_settings/{key}` by a standard `EMPLOYEE`.
