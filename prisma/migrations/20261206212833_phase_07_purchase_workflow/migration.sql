-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_purchases" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "transactionNumber" TEXT NOT NULL,
    "idempotencyKey" TEXT,
    "sellerId" TEXT NOT NULL,
    "partyId" TEXT,
    "createdByUserId" TEXT NOT NULL,
    "approvedByUserId" TEXT,
    "correctionOfPurchaseId" TEXT,
    "branchName" TEXT NOT NULL DEFAULT 'Head Office',
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "currencyCode" TEXT NOT NULL DEFAULT 'INR',
    "subtotalAmount" DECIMAL NOT NULL DEFAULT 0.00,
    "adjustmentAmount" DECIMAL NOT NULL DEFAULT 0.00,
    "adjustmentReason" TEXT,
    "taxAmount" DECIMAL NOT NULL DEFAULT 0.00,
    "totalAmount" DECIMAL NOT NULL DEFAULT 0.00,
    "paymentMethod" TEXT NOT NULL DEFAULT 'CASH',
    "paymentReference" TEXT,
    "declarationConfirmed" BOOLEAN NOT NULL DEFAULT false,
    "remarks" TEXT,
    "purchasedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "approvedAt" DATETIME,
    "voidedAt" DATETIME,
    "voidReason" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "purchases_sellerId_fkey" FOREIGN KEY ("sellerId") REFERENCES "sellers" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "purchases_partyId_fkey" FOREIGN KEY ("partyId") REFERENCES "parties" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "purchases_createdByUserId_fkey" FOREIGN KEY ("createdByUserId") REFERENCES "users" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "purchases_approvedByUserId_fkey" FOREIGN KEY ("approvedByUserId") REFERENCES "users" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "purchases_correctionOfPurchaseId_fkey" FOREIGN KEY ("correctionOfPurchaseId") REFERENCES "purchases" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_purchases" ("approvedAt", "approvedByUserId", "branchName", "createdAt", "createdByUserId", "currencyCode", "id", "partyId", "paymentMethod", "paymentReference", "purchasedAt", "remarks", "sellerId", "status", "subtotalAmount", "taxAmount", "totalAmount", "transactionNumber", "updatedAt", "voidReason", "voidedAt") SELECT "approvedAt", "approvedByUserId", "branchName", "createdAt", "createdByUserId", "currencyCode", "id", "partyId", "paymentMethod", "paymentReference", "purchasedAt", "remarks", "sellerId", "status", "subtotalAmount", "taxAmount", "totalAmount", "transactionNumber", "updatedAt", "voidReason", "voidedAt" FROM "purchases";
DROP TABLE "purchases";
ALTER TABLE "new_purchases" RENAME TO "purchases";
CREATE UNIQUE INDEX "purchases_transactionNumber_key" ON "purchases"("transactionNumber");
CREATE UNIQUE INDEX "purchases_idempotencyKey_key" ON "purchases"("idempotencyKey");
CREATE INDEX "purchases_status_purchasedAt_idx" ON "purchases"("status", "purchasedAt");
CREATE INDEX "purchases_sellerId_purchasedAt_idx" ON "purchases"("sellerId", "purchasedAt");
CREATE INDEX "purchases_partyId_status_idx" ON "purchases"("partyId", "status");
CREATE INDEX "purchases_createdByUserId_purchasedAt_idx" ON "purchases"("createdByUserId", "purchasedAt");
CREATE INDEX "purchases_correctionOfPurchaseId_idx" ON "purchases"("correctionOfPurchaseId");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;
