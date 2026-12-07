/*
  Warnings:

  - Added the required column `pdfSha256Checksum` to the `purchase_receipts` table without a default value. This is not possible if the table is not empty.
  - Added the required column `verificationCode` to the `purchase_receipts` table without a default value. This is not possible if the table is not empty.

*/
-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_purchase_receipts" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "receiptNumber" TEXT NOT NULL,
    "verificationCode" TEXT NOT NULL,
    "purchaseId" TEXT NOT NULL,
    "fileId" TEXT NOT NULL,
    "templateId" TEXT,
    "generatedByUserId" TEXT NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "pdfSha256Checksum" TEXT NOT NULL,
    "issueType" TEXT NOT NULL DEFAULT 'ORIGINAL',
    "status" TEXT NOT NULL DEFAULT 'ISSUED',
    "reissueOfReceiptId" TEXT,
    "reprintCount" INTEGER NOT NULL DEFAULT 0,
    "lastReprintedAt" DATETIME,
    "lastReprintedByUserId" TEXT,
    "voidReason" TEXT,
    "voidedAt" DATETIME,
    "generatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "purchase_receipts_purchaseId_fkey" FOREIGN KEY ("purchaseId") REFERENCES "purchases" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "purchase_receipts_fileId_fkey" FOREIGN KEY ("fileId") REFERENCES "file_metadata" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "purchase_receipts_templateId_fkey" FOREIGN KEY ("templateId") REFERENCES "document_templates" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "purchase_receipts_generatedByUserId_fkey" FOREIGN KEY ("generatedByUserId") REFERENCES "users" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "purchase_receipts_lastReprintedByUserId_fkey" FOREIGN KEY ("lastReprintedByUserId") REFERENCES "users" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "purchase_receipts_reissueOfReceiptId_fkey" FOREIGN KEY ("reissueOfReceiptId") REFERENCES "purchase_receipts" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_purchase_receipts" ("createdAt", "fileId", "generatedAt", "generatedByUserId", "id", "purchaseId", "receiptNumber", "templateId", "updatedAt", "version") SELECT "createdAt", "fileId", "generatedAt", "generatedByUserId", "id", "purchaseId", "receiptNumber", "templateId", "updatedAt", "version" FROM "purchase_receipts";
DROP TABLE "purchase_receipts";
ALTER TABLE "new_purchase_receipts" RENAME TO "purchase_receipts";
CREATE UNIQUE INDEX "purchase_receipts_receiptNumber_key" ON "purchase_receipts"("receiptNumber");
CREATE UNIQUE INDEX "purchase_receipts_verificationCode_key" ON "purchase_receipts"("verificationCode");
CREATE INDEX "purchase_receipts_purchaseId_idx" ON "purchase_receipts"("purchaseId");
CREATE INDEX "purchase_receipts_status_generatedAt_idx" ON "purchase_receipts"("status", "generatedAt");
CREATE TABLE "new_terms_acceptances" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "purchaseId" TEXT NOT NULL,
    "sellerId" TEXT NOT NULL,
    "termsVersionId" TEXT NOT NULL,
    "acceptedByName" TEXT NOT NULL,
    "sellerReviewedCompleteText" BOOLEAN NOT NULL DEFAULT true,
    "acceptanceMode" TEXT NOT NULL DEFAULT 'SELLER_ATTESTED_WITH_WITNESS',
    "employeeConfirmedByUserId" TEXT,
    "employeeConfirmedAt" DATETIME,
    "employeeConfirmationNote" TEXT,
    "signatureId" TEXT,
    "snapshotContent" TEXT,
    "snapshotHash" TEXT NOT NULL,
    "ipAddress" TEXT,
    "deviceInfo" TEXT,
    "acceptedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "terms_acceptances_purchaseId_fkey" FOREIGN KEY ("purchaseId") REFERENCES "purchases" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "terms_acceptances_sellerId_fkey" FOREIGN KEY ("sellerId") REFERENCES "sellers" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "terms_acceptances_termsVersionId_fkey" FOREIGN KEY ("termsVersionId") REFERENCES "terms_versions" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "terms_acceptances_employeeConfirmedByUserId_fkey" FOREIGN KEY ("employeeConfirmedByUserId") REFERENCES "users" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "terms_acceptances_signatureId_fkey" FOREIGN KEY ("signatureId") REFERENCES "digital_signatures" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_terms_acceptances" ("acceptedAt", "acceptedByName", "createdAt", "deviceInfo", "id", "ipAddress", "purchaseId", "sellerId", "snapshotHash", "termsVersionId", "updatedAt") SELECT "acceptedAt", "acceptedByName", "createdAt", "deviceInfo", "id", "ipAddress", "purchaseId", "sellerId", "snapshotHash", "termsVersionId", "updatedAt" FROM "terms_acceptances";
DROP TABLE "terms_acceptances";
ALTER TABLE "new_terms_acceptances" RENAME TO "terms_acceptances";
CREATE UNIQUE INDEX "terms_acceptances_purchaseId_key" ON "terms_acceptances"("purchaseId");
CREATE UNIQUE INDEX "terms_acceptances_signatureId_key" ON "terms_acceptances"("signatureId");
CREATE INDEX "terms_acceptances_termsVersionId_idx" ON "terms_acceptances"("termsVersionId");
CREATE INDEX "terms_acceptances_sellerId_idx" ON "terms_acceptances"("sellerId");
CREATE TABLE "new_terms_versions" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "versionCode" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "contentHash" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PUBLISHED',
    "requiresSellerSignature" BOOLEAN NOT NULL DEFAULT false,
    "isActive" BOOLEAN NOT NULL DEFAULT false,
    "createdByUserId" TEXT,
    "updatedByUserId" TEXT,
    "publishedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);
INSERT INTO "new_terms_versions" ("content", "contentHash", "createdAt", "id", "isActive", "publishedAt", "title", "updatedAt", "versionCode") SELECT "content", "contentHash", "createdAt", "id", "isActive", "publishedAt", "title", "updatedAt", "versionCode" FROM "terms_versions";
DROP TABLE "terms_versions";
ALTER TABLE "new_terms_versions" RENAME TO "terms_versions";
CREATE UNIQUE INDEX "terms_versions_versionCode_key" ON "terms_versions"("versionCode");
CREATE INDEX "terms_versions_isActive_status_idx" ON "terms_versions"("isActive", "status");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;
