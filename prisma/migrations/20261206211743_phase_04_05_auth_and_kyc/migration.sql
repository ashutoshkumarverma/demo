-- CreateTable
CREATE TABLE "user_sessions" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "tokenFamilyId" TEXT NOT NULL,
    "refreshTokenHash" TEXT NOT NULL,
    "replacedBySessionId" TEXT,
    "revokedAt" DATETIME,
    "revokedReason" TEXT,
    "userAgent" TEXT,
    "ipAddress" TEXT,
    "expiresAt" DATETIME NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "user_sessions_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "password_reset_tokens" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "expiresAt" DATETIME NOT NULL,
    "usedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "password_reset_tokens_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_seller_verifications" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "verificationRef" TEXT NOT NULL,
    "sellerId" TEXT NOT NULL,
    "documentType" TEXT NOT NULL,
    "verificationProvider" TEXT NOT NULL DEFAULT 'SANDBOX_TEST_ADAPTER',
    "providerReferenceId" TEXT,
    "maskedIdentifier" TEXT NOT NULL,
    "isSandboxVerification" BOOLEAN NOT NULL DEFAULT false,
    "providerPayloadSummary" TEXT,
    "frontFileId" TEXT,
    "backFileId" TEXT,
    "selfieFileId" TEXT,
    "status" TEXT NOT NULL DEFAULT 'NOT_STARTED',
    "rejectionReason" TEXT,
    "verifiedByUserId" TEXT,
    "initiatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "verifiedAt" DATETIME,
    "expiresAt" DATETIME,
    "retentionUntil" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "seller_verifications_sellerId_fkey" FOREIGN KEY ("sellerId") REFERENCES "sellers" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "seller_verifications_verifiedByUserId_fkey" FOREIGN KEY ("verifiedByUserId") REFERENCES "users" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "seller_verifications_frontFileId_fkey" FOREIGN KEY ("frontFileId") REFERENCES "file_metadata" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "seller_verifications_backFileId_fkey" FOREIGN KEY ("backFileId") REFERENCES "file_metadata" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "seller_verifications_selfieFileId_fkey" FOREIGN KEY ("selfieFileId") REFERENCES "file_metadata" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_seller_verifications" ("backFileId", "createdAt", "documentType", "expiresAt", "frontFileId", "id", "maskedIdentifier", "providerReferenceId", "rejectionReason", "selfieFileId", "sellerId", "status", "updatedAt", "verificationProvider", "verificationRef", "verifiedAt", "verifiedByUserId") SELECT "backFileId", "createdAt", "documentType", "expiresAt", "frontFileId", "id", "maskedIdentifier", "providerReferenceId", "rejectionReason", "selfieFileId", "sellerId", "status", "updatedAt", "verificationProvider", "verificationRef", "verifiedAt", "verifiedByUserId" FROM "seller_verifications";
DROP TABLE "seller_verifications";
ALTER TABLE "new_seller_verifications" RENAME TO "seller_verifications";
CREATE UNIQUE INDEX "seller_verifications_verificationRef_key" ON "seller_verifications"("verificationRef");
CREATE INDEX "seller_verifications_sellerId_status_idx" ON "seller_verifications"("sellerId", "status");
CREATE INDEX "seller_verifications_providerReferenceId_idx" ON "seller_verifications"("providerReferenceId");
CREATE TABLE "new_sellers" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "sellerCode" TEXT NOT NULL,
    "partyId" TEXT,
    "sellerType" TEXT NOT NULL,
    "classificationNotes" TEXT,
    "fullName" TEXT NOT NULL,
    "businessName" TEXT,
    "primaryPhone" TEXT NOT NULL,
    "secondaryPhone" TEXT,
    "email" TEXT,
    "payoutMethod" TEXT,
    "payoutAccountMasked" TEXT,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "blockReason" TEXT,
    "retentionUntil" DATETIME,
    "createdByUserId" TEXT,
    "updatedByUserId" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    "deletedAt" DATETIME,
    CONSTRAINT "sellers_partyId_fkey" FOREIGN KEY ("partyId") REFERENCES "parties" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "sellers_createdByUserId_fkey" FOREIGN KEY ("createdByUserId") REFERENCES "users" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "sellers_updatedByUserId_fkey" FOREIGN KEY ("updatedByUserId") REFERENCES "users" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_sellers" ("blockReason", "businessName", "createdAt", "deletedAt", "email", "fullName", "id", "partyId", "payoutAccountMasked", "payoutMethod", "primaryPhone", "secondaryPhone", "sellerCode", "sellerType", "status", "updatedAt") SELECT "blockReason", "businessName", "createdAt", "deletedAt", "email", "fullName", "id", "partyId", "payoutAccountMasked", "payoutMethod", "primaryPhone", "secondaryPhone", "sellerCode", "sellerType", "status", "updatedAt" FROM "sellers";
DROP TABLE "sellers";
ALTER TABLE "new_sellers" RENAME TO "sellers";
CREATE UNIQUE INDEX "sellers_sellerCode_key" ON "sellers"("sellerCode");
CREATE UNIQUE INDEX "sellers_primaryPhone_key" ON "sellers"("primaryPhone");
CREATE INDEX "sellers_fullName_idx" ON "sellers"("fullName");
CREATE INDEX "sellers_partyId_idx" ON "sellers"("partyId");
CREATE INDEX "sellers_status_deletedAt_idx" ON "sellers"("status", "deletedAt");
CREATE TABLE "new_users" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "employeeCode" TEXT NOT NULL,
    "fullName" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "branchName" TEXT NOT NULL DEFAULT 'Head Office',
    "maxPurchaseLimit" DECIMAL NOT NULL DEFAULT 50000.00,
    "status" TEXT NOT NULL DEFAULT 'PENDING_APPROVAL',
    "tokenVersion" INTEGER NOT NULL DEFAULT 1,
    "failedLoginCount" INTEGER NOT NULL DEFAULT 0,
    "lockedUntil" DATETIME,
    "lastLoginAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    "deletedAt" DATETIME
);
INSERT INTO "new_users" ("branchName", "createdAt", "deletedAt", "email", "employeeCode", "failedLoginCount", "fullName", "id", "lastLoginAt", "lockedUntil", "maxPurchaseLimit", "passwordHash", "phone", "status", "updatedAt") SELECT "branchName", "createdAt", "deletedAt", "email", "employeeCode", "failedLoginCount", "fullName", "id", "lastLoginAt", "lockedUntil", "maxPurchaseLimit", "passwordHash", "phone", "status", "updatedAt" FROM "users";
DROP TABLE "users";
ALTER TABLE "new_users" RENAME TO "users";
CREATE UNIQUE INDEX "users_employeeCode_key" ON "users"("employeeCode");
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");
CREATE UNIQUE INDEX "users_phone_key" ON "users"("phone");
CREATE INDEX "users_status_deletedAt_idx" ON "users"("status", "deletedAt");
CREATE INDEX "users_branchName_idx" ON "users"("branchName");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

-- CreateIndex
CREATE UNIQUE INDEX "user_sessions_refreshTokenHash_key" ON "user_sessions"("refreshTokenHash");

-- CreateIndex
CREATE INDEX "user_sessions_userId_revokedAt_idx" ON "user_sessions"("userId", "revokedAt");

-- CreateIndex
CREATE INDEX "user_sessions_tokenFamilyId_idx" ON "user_sessions"("tokenFamilyId");

-- CreateIndex
CREATE UNIQUE INDEX "password_reset_tokens_tokenHash_key" ON "password_reset_tokens"("tokenHash");

-- CreateIndex
CREATE INDEX "password_reset_tokens_userId_expiresAt_idx" ON "password_reset_tokens"("userId", "expiresAt");
