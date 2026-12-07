# MAS Q TRADING — Business Workflows & User Journeys

**Document ID:** MQT-DOC-003  
**Version:** 1.0  
**Status:** Draft — Pending Client Approval  

---

## 1. End-to-End Business Workflows

### 1.1 Workflow 1: Employee Onboarding & Access Control
1. **Initiation:** Either (a) Admin directly creates an Employee profile in Admin Dashboard, or (b) Employee submits self-registration on Mobile App.
2. **Pending State:** Self-registered user is created with `status = PENDING_APPROVAL` and cannot log in to operational screens.
3. **Notification:** System sends an in-app notification to Admins (`NEW_EMPLOYEE_REGISTRATION`).
4. **Admin Review:** Admin opens `Employee Management`, assigns Role (`EMPLOYEE` or `SUPERVISOR`), Branch, and `max_purchase_limit`, then clicks **Approve & Activate**.
5. **Audit & Access:** Audit log records activation; Employee can now sign in on the Mobile App.

---

### 1.2 Workflow 2: Seller Registration & KYC Verification
1. **Lookup First:** Employee searches Seller Directory by Phone Number or Name to prevent duplicate party profiles.
2. **New Seller Entry:** If not found, Employee selects Seller Type (`INDIVIDUAL`, `DEALER`, `BUSINESS`) and enters Name, Phone, Address, and optional Tax/Bank details.
3. **KYC Capture:** Employee selects ID Type, enters ID Number, captures Front Photo, Back Photo, and Live Seller Selfie.
4. **Initial Status:** Seller KYC enters `PENDING_REVIEW` (if captured by Employee) or `VERIFIED` (if verified directly by Admin).
5. **Transaction Gate:**
   - Under `FLEXIBLE_KYC` mode (default): Employee can proceed with purchase while KYC is `PENDING_REVIEW`; Admin verifies asynchronously in the KYC Queue.
   - Under `STRICT_KYC` mode: Purchase pauses at `PENDING_APPROVAL` until Admin marks KYC `VERIFIED`.
6. **Rejection Handling:** If Admin rejects KYC (e.g., blurry ID), Seller is flagged `REJECTED` with reason, Employee receives notification, and future purchases for that seller require re-uploaded valid KYC.

---

### 1.3 Workflow 3: Single & Multi-Device Purchase Transaction Lifecycle

```
[Start New Purchase]
        |
        v
[Select / Register Seller] --> (Blocked Seller?) --YES--> [HARD STOP: Cannot Purchase]
        | NO
        v
[Add Device 1..N]
  |-- Select Brand, Model, Storage, Color
  |-- Scan / Enter IMEI-1, IMEI-2, Serial
  |     |-- Luhn Check Fails? --> [Inline Validation Error]
  |     |-- Duplicate IMEI Found?
  |           |-- In Same Txn? --> [HARD BLOCK]
  |           |-- In Existing DB? --> [Check Policy: STRICT_BLOCK or ROUTE_ADMIN_APPROVAL]
  |-- Fill Condition Grade & Functional Checklist
  |-- Capture Minimum Required Device Photos
  |-- Enter Agreed Unit Price
        |
        v
[Review Totals & Payment Mode] --> (Save as Draft?) --> [DRAFT]
        | Proceed
        v
[Display Active T&C + Seller Accepts Checkbox]
        |
        v
[Capture Seller Digital Signature (+ Optional Employee Signature)]
        |
        v
[Submit Atomic Transaction]
        |
        +---(Amount > Employee Limit OR KYC Strict Hold OR Duplicate Override)---> [PENDING_APPROVAL] ---> Admin Approves ---> [COMPLETED]
        |                                                                                     \---> Admin Rejects ---> [REJECTED]
        |
        +---(All Checks Passed Within Authority)---> [COMPLETED]
                                                         |
                                                         v
                                            [Generate Purchase Receipt PDF]
```

#### Immutability & Voiding Rule
- Once a transaction reaches `COMPLETED`, financial figures, device IMEIs, seller linkage, T&C snapshot, and signature **cannot be edited**.
- If an error occurred (e.g., wrong price entered or deal cancelled before payout), an authorized Admin executes **Void Transaction** with a mandatory reason.
- Voiding marks status as `VOIDED`, releases the IMEIs from active duplicate blocking (while retaining history), logs full before/after state in Audit Logs, and excludes the transaction from active financial totals.

---

### 1.4 Workflow 4: IMEI Scanning & Duplicate Detection
1. Employee taps **Scan IMEI** on Device Form $\rightarrow$ Mobile Camera opens barcode scanner.
2. Barcode detected (or manual 15-digit IMEI typed) $\rightarrow$ Client validates 15 digits & Luhn check digit immediately.
3. Client queries `GET /api/imei/check?imei1=...&imei2=...&serial=...`.
4. Backend searches `devices` joined with `purchase_transactions` where transaction status is in (`DRAFT`, `PENDING_APPROVAL`, `COMPLETED`).
5. **Cross-Field Check:** Matches `input.imei1` against stored `imei1` OR `imei2`, and `input.imei2` against stored `imei1` OR `imei2`.
6. **Outcome:**
   - **No Match:** Green badge `IMEI Clear`.
   - **Match Found:** Red warning card displaying previous Transaction ID, Date, and Model.
     - If `STRICT_BLOCK`: Employee cannot add device.
     - If `ALLOW_ADMIN_OVERRIDE`: Employee may flag as "Legitimate Re-purchase / Buyback" with justification, forcing transaction into `PENDING_APPROVAL` and notifying Admin.

---

### 1.5 Workflow 5: Delivery Challan Generation & Transit
1. **Trigger:** Needed when (a) bulk phones bought from a dealer need a transit/handover slip, or (b) phones bought at a branch/field are dispatched to Head Office/Warehouse.
2. **Creation:** Admin (or Supervisor/permitted Employee) opens **Create Delivery Challan**, selects source Purchase Transaction(s) or individual `COMPLETED` devices not currently attached to an active `DISPATCHED` challan.
3. **Transit Metadata:** Enters From Location, To Location, Handler/Courier Name, Vehicle No., Purpose, and Remarks.
4. **Issuance:** System assigns unique `MQT-DC-YYYYMMDD-XXXX`, sets status to `DISPATCHED`, and generates a printable **Delivery Challan PDF** on Company Letterhead.
5. **Receipt Confirmation:** Receiving Admin marks Challan as `RECEIVED` upon physical verification at destination warehouse.

---

### 1.6 Workflow 6: Database Backup & Recovery
1. **Backup Execution:** Super Admin clicks **Create Backup** (or scheduled daily cron runs). Server exports consistent database dump + checksum SHA-256 + schema version manifest into protected backup directory.
2. **Verification:** Backup record appears in Console with status `SUCCESS`, file size, and download button.
3. **Recovery Execution:** Super Admin selects a backup (or uploads `.sql.gz`/`.tar.gz` archive) $\rightarrow$ System validates checksum & schema compatibility $\rightarrow$ Admin enters confirmation phrase & password $\rightarrow$ System automatically creates a `pre_restore_snapshot` $\rightarrow$ Restores data $\rightarrow$ Logs restoration in Audit Log.

---

## 2. Detailed User Journeys

### Journey A: Walk-In Individual Phone Purchase (Employee Mobile App)
- **Actor:** Field Employee (`Rajesh`), Walk-in Seller (`Amit Sharma`) selling 1 used iPhone 14 Pro.
- **Steps:**
  1. Rajesh opens Mobile App, logs in, taps **Quick IMEI Check**, scans the barcode on Amit's phone box. System shows `IMEI Clear`.
  2. Rajesh taps **New Purchase**, searches Amit's phone number (`98XXXXXXXX`) — not found $\rightarrow$ taps **Quick Register Seller**, fills name/address, photographs Amit's National ID (front/back) and takes Amit's live selfie.
  3. On **Step 2 (Add Device)**, Rajesh selects `Apple > iPhone 14 Pro > 256GB`, scans IMEI-1, checks iCloud Lock = Cleared, selects `Grade B - Good`, takes 3 photos (Front, Back, IMEI screen), and enters agreed price `₹52,000`.
  4. On **Step 3 (Review & T&C)**, Rajesh hands the phone to Amit to review the summary and check the **Terms & Conditions Acceptance** box.
  5. On **Step 4 (Signature)**, Amit signs on the touch screen. Rajesh taps **Submit Purchase**.
  6. Since `₹52,000` is within Rajesh's `₹75,000` limit, status immediately becomes `COMPLETED` (`MQT-PUR-20261206-0014`).
  7. Rajesh downloads/shares the branded **Purchase Receipt PDF** with Amit via device share sheet or prints it.

### Journey B: Multi-Device B2B Dealer Procurement & Challan (Employee + Admin)
- **Actor:** Supervisor (`Neha`), Registered Dealer (`City Mobiles Wholesale`) selling 6 mixed Samsung & OnePlus phones totaling `₹1,85,000`.
- **Steps:**
  1. Neha selects existing verified dealer `City Mobiles Wholesale`.
  2. Adds 6 devices sequentially using barcode scan + quick photo capture (`Add Another Device` button keeps the wizard open without leaving the transaction).
  3. Subtotal updates live to `₹1,85,000`. Payment mode set to `BANK_TRANSFER`.
  4. Dealer representative accepts T&C and signs digitally.
  5. Because `₹1,85,000` exceeds Neha's `₹1,50,000` auto-approval threshold, transaction enters `PENDING_APPROVAL` and alerts Admin.
  6. Admin (`Masood`) receives notification on Web Dashboard, inspects the 6 IMEIs, photos, and dealer KYC, and clicks **Approve**.
  7. Status flips to `COMPLETED`; Admin clicks **Generate Delivery Challan** for the 6 units (`MQT-DC-20261206-0003`) to dispatch stock to the Main Warehouse.

### Journey C: Compliance Audit, Reporting & Duplicate Investigation (Admin Web Dashboard)
- **Actor:** Admin / Owner.
- **Steps:**
  1. Employee accidentally tries to scan an IMEI bought 3 weeks earlier. System blocks submission and fires a `DUPLICATE_IMEI_ATTEMPT` alert.
  2. Admin clicks the notification $\rightarrow$ opens **IMEI Registry**, views original transaction `MQT-PUR-20261115-0082`, seller KYC, and device photos to verify whether it is a mistake or suspicious attempt.
  3. At month-end, Admin opens **Reports Center**, exports **Daily**, **Party-Wise**, **Brand/Model-Wise**, and **Employee-Wise** CSV/PDF reports for accounting.
  4. Admin verifies **Audit Logs** show zero unauthorized edits and downloads a verified **Database Backup** archive.
