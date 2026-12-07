-- CreateTable
CREATE TABLE "users" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "employeeCode" TEXT NOT NULL,
    "fullName" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "branchName" TEXT NOT NULL DEFAULT 'Head Office',
    "maxPurchaseLimit" DECIMAL NOT NULL DEFAULT 50000.00,
    "status" TEXT NOT NULL DEFAULT 'PENDING_APPROVAL',
    "failedLoginCount" INTEGER NOT NULL DEFAULT 0,
    "lockedUntil" DATETIME,
    "lastLoginAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    "deletedAt" DATETIME
);

-- CreateTable
CREATE TABLE "roles" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "isSystem" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    "deletedAt" DATETIME
);

-- CreateTable
CREATE TABLE "permissions" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "code" TEXT NOT NULL,
    "module" TEXT NOT NULL,
    "description" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "user_roles" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "roleId" TEXT NOT NULL,
    "assignedByUserId" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "user_roles_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "user_roles_roleId_fkey" FOREIGN KEY ("roleId") REFERENCES "roles" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "user_roles_assignedByUserId_fkey" FOREIGN KEY ("assignedByUserId") REFERENCES "users" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "role_permissions" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "roleId" TEXT NOT NULL,
    "permissionId" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "role_permissions_roleId_fkey" FOREIGN KEY ("roleId") REFERENCES "roles" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "role_permissions_permissionId_fkey" FOREIGN KEY ("permissionId") REFERENCES "permissions" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "parties" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "partyCode" TEXT NOT NULL,
    "partyType" TEXT NOT NULL,
    "legalName" TEXT NOT NULL,
    "tradeName" TEXT,
    "primaryPhone" TEXT NOT NULL,
    "email" TEXT,
    "taxNumber" TEXT,
    "isBlocked" BOOLEAN NOT NULL DEFAULT false,
    "notes" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    "deletedAt" DATETIME
);

-- CreateTable
CREATE TABLE "sellers" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "sellerCode" TEXT NOT NULL,
    "partyId" TEXT,
    "sellerType" TEXT NOT NULL,
    "fullName" TEXT NOT NULL,
    "businessName" TEXT,
    "primaryPhone" TEXT NOT NULL,
    "secondaryPhone" TEXT,
    "email" TEXT,
    "payoutMethod" TEXT,
    "payoutAccountMasked" TEXT,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "blockReason" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    "deletedAt" DATETIME,
    CONSTRAINT "sellers_partyId_fkey" FOREIGN KEY ("partyId") REFERENCES "parties" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "seller_addresses" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "sellerId" TEXT NOT NULL,
    "addressType" TEXT NOT NULL DEFAULT 'RESIDENTIAL',
    "line1" TEXT NOT NULL,
    "line2" TEXT,
    "city" TEXT NOT NULL,
    "state" TEXT NOT NULL,
    "postalCode" TEXT,
    "country" TEXT NOT NULL DEFAULT 'India',
    "isPrimary" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    "deletedAt" DATETIME,
    CONSTRAINT "seller_addresses_sellerId_fkey" FOREIGN KEY ("sellerId") REFERENCES "sellers" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "seller_verifications" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "verificationRef" TEXT NOT NULL,
    "sellerId" TEXT NOT NULL,
    "documentType" TEXT NOT NULL,
    "verificationProvider" TEXT NOT NULL DEFAULT 'MANUAL_REDACTED_ID',
    "providerReferenceId" TEXT,
    "maskedIdentifier" TEXT NOT NULL,
    "frontFileId" TEXT,
    "backFileId" TEXT,
    "selfieFileId" TEXT,
    "status" TEXT NOT NULL DEFAULT 'PENDING_REVIEW',
    "rejectionReason" TEXT,
    "verifiedByUserId" TEXT,
    "verifiedAt" DATETIME,
    "expiresAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "seller_verifications_sellerId_fkey" FOREIGN KEY ("sellerId") REFERENCES "sellers" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "seller_verifications_verifiedByUserId_fkey" FOREIGN KEY ("verifiedByUserId") REFERENCES "users" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "seller_verifications_frontFileId_fkey" FOREIGN KEY ("frontFileId") REFERENCES "file_metadata" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "seller_verifications_backFileId_fkey" FOREIGN KEY ("backFileId") REFERENCES "file_metadata" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "seller_verifications_selfieFileId_fkey" FOREIGN KEY ("selfieFileId") REFERENCES "file_metadata" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "verification_consents" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "consentRef" TEXT NOT NULL,
    "sellerId" TEXT NOT NULL,
    "verificationId" TEXT,
    "purpose" TEXT NOT NULL,
    "consentText" TEXT NOT NULL,
    "consentAccepted" BOOLEAN NOT NULL DEFAULT true,
    "capturedIp" TEXT,
    "capturedDevice" TEXT,
    "consentedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "verification_consents_sellerId_fkey" FOREIGN KEY ("sellerId") REFERENCES "sellers" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "verification_consents_verificationId_fkey" FOREIGN KEY ("verificationId") REFERENCES "seller_verifications" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "brands" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    "deletedAt" DATETIME
);

-- CreateTable
CREATE TABLE "device_models" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "brandId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "modelNumber" TEXT,
    "storageSpec" TEXT NOT NULL,
    "ramSpec" TEXT,
    "supportsDualSim" BOOLEAN NOT NULL DEFAULT true,
    "referencePriceA" DECIMAL,
    "referencePriceB" DECIMAL,
    "referencePriceC" DECIMAL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    "deletedAt" DATETIME,
    CONSTRAINT "device_models_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "brands" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "devices" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "deviceCode" TEXT NOT NULL,
    "brandId" TEXT NOT NULL,
    "modelId" TEXT NOT NULL,
    "color" TEXT,
    "serialNumber" TEXT,
    "conditionGrade" TEXT NOT NULL,
    "functionalChecks" TEXT NOT NULL,
    "accessoriesIncluded" TEXT,
    "notes" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    "deletedAt" DATETIME,
    CONSTRAINT "devices_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "brands" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "devices_modelId_fkey" FOREIGN KEY ("modelId") REFERENCES "device_models" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "device_imeis" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "deviceId" TEXT NOT NULL,
    "slotIndex" INTEGER NOT NULL DEFAULT 1,
    "imeiNumber" TEXT NOT NULL,
    "isValidLuhn" BOOLEAN NOT NULL DEFAULT true,
    "isPrimary" BOOLEAN NOT NULL DEFAULT false,
    "recordStatus" TEXT NOT NULL DEFAULT 'ACTIVE_INVENTORY',
    "duplicateDisposition" TEXT NOT NULL DEFAULT 'CLEAR',
    "overrideReason" TEXT,
    "overrideApprovedById" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "device_imeis_deviceId_fkey" FOREIGN KEY ("deviceId") REFERENCES "devices" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "device_imeis_overrideApprovedById_fkey" FOREIGN KEY ("overrideApprovedById") REFERENCES "users" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "device_images" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "deviceId" TEXT NOT NULL,
    "fileId" TEXT NOT NULL,
    "slot" TEXT NOT NULL,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "device_images_deviceId_fkey" FOREIGN KEY ("deviceId") REFERENCES "devices" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "device_images_fileId_fkey" FOREIGN KEY ("fileId") REFERENCES "file_metadata" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "purchases" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "transactionNumber" TEXT NOT NULL,
    "sellerId" TEXT NOT NULL,
    "partyId" TEXT,
    "createdByUserId" TEXT NOT NULL,
    "approvedByUserId" TEXT,
    "branchName" TEXT NOT NULL DEFAULT 'Head Office',
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "currencyCode" TEXT NOT NULL DEFAULT 'INR',
    "subtotalAmount" DECIMAL NOT NULL DEFAULT 0.00,
    "taxAmount" DECIMAL NOT NULL DEFAULT 0.00,
    "totalAmount" DECIMAL NOT NULL DEFAULT 0.00,
    "paymentMethod" TEXT NOT NULL DEFAULT 'CASH',
    "paymentReference" TEXT,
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
    CONSTRAINT "purchases_approvedByUserId_fkey" FOREIGN KEY ("approvedByUserId") REFERENCES "users" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "purchase_items" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "purchaseId" TEXT NOT NULL,
    "deviceId" TEXT NOT NULL,
    "agreedUnitPrice" DECIMAL NOT NULL,
    "itemRemarks" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "purchase_items_purchaseId_fkey" FOREIGN KEY ("purchaseId") REFERENCES "purchases" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "purchase_items_deviceId_fkey" FOREIGN KEY ("deviceId") REFERENCES "devices" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "purchase_status_history" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "purchaseId" TEXT NOT NULL,
    "fromStatus" TEXT,
    "toStatus" TEXT NOT NULL,
    "changedByUserId" TEXT NOT NULL,
    "reason" TEXT,
    "metadataJson" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "purchase_status_history_purchaseId_fkey" FOREIGN KEY ("purchaseId") REFERENCES "purchases" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "purchase_status_history_changedByUserId_fkey" FOREIGN KEY ("changedByUserId") REFERENCES "users" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "terms_versions" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "versionCode" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "contentHash" TEXT NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT false,
    "publishedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "terms_acceptances" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "purchaseId" TEXT NOT NULL,
    "sellerId" TEXT NOT NULL,
    "termsVersionId" TEXT NOT NULL,
    "acceptedByName" TEXT NOT NULL,
    "snapshotHash" TEXT NOT NULL,
    "ipAddress" TEXT,
    "deviceInfo" TEXT,
    "acceptedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "terms_acceptances_purchaseId_fkey" FOREIGN KEY ("purchaseId") REFERENCES "purchases" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "terms_acceptances_sellerId_fkey" FOREIGN KEY ("sellerId") REFERENCES "sellers" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "terms_acceptances_termsVersionId_fkey" FOREIGN KEY ("termsVersionId") REFERENCES "terms_versions" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "digital_signatures" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "signatureRef" TEXT NOT NULL,
    "purchaseId" TEXT NOT NULL,
    "signerRole" TEXT NOT NULL,
    "signerName" TEXT NOT NULL,
    "fileId" TEXT NOT NULL,
    "signedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "digital_signatures_purchaseId_fkey" FOREIGN KEY ("purchaseId") REFERENCES "purchases" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "digital_signatures_fileId_fkey" FOREIGN KEY ("fileId") REFERENCES "file_metadata" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "purchase_receipts" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "receiptNumber" TEXT NOT NULL,
    "purchaseId" TEXT NOT NULL,
    "fileId" TEXT NOT NULL,
    "templateId" TEXT,
    "generatedByUserId" TEXT NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "generatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "purchase_receipts_purchaseId_fkey" FOREIGN KEY ("purchaseId") REFERENCES "purchases" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "purchase_receipts_fileId_fkey" FOREIGN KEY ("fileId") REFERENCES "file_metadata" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "purchase_receipts_templateId_fkey" FOREIGN KEY ("templateId") REFERENCES "document_templates" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "purchase_receipts_generatedByUserId_fkey" FOREIGN KEY ("generatedByUserId") REFERENCES "users" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "delivery_challans" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "challanNumber" TEXT NOT NULL,
    "purpose" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "partyId" TEXT,
    "fromLocation" TEXT NOT NULL,
    "toLocation" TEXT NOT NULL,
    "handlerName" TEXT NOT NULL,
    "handlerPhone" TEXT,
    "vehicleNumber" TEXT,
    "remarks" TEXT,
    "fileId" TEXT,
    "templateId" TEXT,
    "createdByUserId" TEXT NOT NULL,
    "receivedByUserId" TEXT,
    "dispatchedAt" DATETIME,
    "receivedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    "deletedAt" DATETIME,
    CONSTRAINT "delivery_challans_partyId_fkey" FOREIGN KEY ("partyId") REFERENCES "parties" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "delivery_challans_fileId_fkey" FOREIGN KEY ("fileId") REFERENCES "file_metadata" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "delivery_challans_templateId_fkey" FOREIGN KEY ("templateId") REFERENCES "document_templates" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "delivery_challans_createdByUserId_fkey" FOREIGN KEY ("createdByUserId") REFERENCES "users" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "delivery_challans_receivedByUserId_fkey" FOREIGN KEY ("receivedByUserId") REFERENCES "users" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "challan_items" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "challanId" TEXT NOT NULL,
    "deviceId" TEXT NOT NULL,
    "notes" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "challan_items_challanId_fkey" FOREIGN KEY ("challanId") REFERENCES "delivery_challans" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "challan_items_deviceId_fkey" FOREIGN KEY ("deviceId") REFERENCES "devices" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "document_templates" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "templateCode" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "templateType" TEXT NOT NULL,
    "companyName" TEXT NOT NULL,
    "tagline" TEXT,
    "addressLine" TEXT NOT NULL,
    "taxNumber" TEXT,
    "contactPhone" TEXT,
    "contactEmail" TEXT,
    "footerText" TEXT,
    "logoFileId" TEXT,
    "stampFileId" TEXT,
    "isDefault" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    "deletedAt" DATETIME,
    CONSTRAINT "document_templates_logoFileId_fkey" FOREIGN KEY ("logoFileId") REFERENCES "file_metadata" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "document_templates_stampFileId_fkey" FOREIGN KEY ("stampFileId") REFERENCES "file_metadata" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "company_settings" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "settingKey" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "settingValueJson" TEXT NOT NULL,
    "description" TEXT,
    "updatedByUserId" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "company_settings_updatedByUserId_fkey" FOREIGN KEY ("updatedByUserId") REFERENCES "users" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "audit_logs" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "actorUserId" TEXT,
    "actorRole" TEXT,
    "action" TEXT NOT NULL,
    "entityType" TEXT NOT NULL,
    "entityId" TEXT NOT NULL,
    "beforeJson" TEXT,
    "afterJson" TEXT,
    "reason" TEXT,
    "ipAddress" TEXT,
    "userAgent" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "audit_logs_actorUserId_fkey" FOREIGN KEY ("actorUserId") REFERENCES "users" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "notifications" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "recipientUserId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "severity" TEXT NOT NULL DEFAULT 'INFO',
    "title" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "entityType" TEXT,
    "entityId" TEXT,
    "isRead" BOOLEAN NOT NULL DEFAULT false,
    "readAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "notifications_recipientUserId_fkey" FOREIGN KEY ("recipientUserId") REFERENCES "users" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "file_metadata" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "referenceNumber" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "storageDriver" TEXT NOT NULL DEFAULT 'local',
    "storageKey" TEXT NOT NULL,
    "originalName" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "sha256Checksum" TEXT NOT NULL,
    "uploadedByUserId" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    "deletedAt" DATETIME,
    CONSTRAINT "file_metadata_uploadedByUserId_fkey" FOREIGN KEY ("uploadedByUserId") REFERENCES "users" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateIndex
CREATE UNIQUE INDEX "users_employeeCode_key" ON "users"("employeeCode");

-- CreateIndex
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");

-- CreateIndex
CREATE UNIQUE INDEX "users_phone_key" ON "users"("phone");

-- CreateIndex
CREATE INDEX "users_status_deletedAt_idx" ON "users"("status", "deletedAt");

-- CreateIndex
CREATE INDEX "users_branchName_idx" ON "users"("branchName");

-- CreateIndex
CREATE UNIQUE INDEX "roles_code_key" ON "roles"("code");

-- CreateIndex
CREATE UNIQUE INDEX "permissions_code_key" ON "permissions"("code");

-- CreateIndex
CREATE INDEX "permissions_module_idx" ON "permissions"("module");

-- CreateIndex
CREATE INDEX "user_roles_roleId_idx" ON "user_roles"("roleId");

-- CreateIndex
CREATE UNIQUE INDEX "user_roles_userId_roleId_key" ON "user_roles"("userId", "roleId");

-- CreateIndex
CREATE INDEX "role_permissions_permissionId_idx" ON "role_permissions"("permissionId");

-- CreateIndex
CREATE UNIQUE INDEX "role_permissions_roleId_permissionId_key" ON "role_permissions"("roleId", "permissionId");

-- CreateIndex
CREATE UNIQUE INDEX "parties_partyCode_key" ON "parties"("partyCode");

-- CreateIndex
CREATE INDEX "parties_primaryPhone_idx" ON "parties"("primaryPhone");

-- CreateIndex
CREATE INDEX "parties_partyType_isBlocked_idx" ON "parties"("partyType", "isBlocked");

-- CreateIndex
CREATE UNIQUE INDEX "sellers_sellerCode_key" ON "sellers"("sellerCode");

-- CreateIndex
CREATE UNIQUE INDEX "sellers_primaryPhone_key" ON "sellers"("primaryPhone");

-- CreateIndex
CREATE INDEX "sellers_fullName_idx" ON "sellers"("fullName");

-- CreateIndex
CREATE INDEX "sellers_partyId_idx" ON "sellers"("partyId");

-- CreateIndex
CREATE INDEX "sellers_status_deletedAt_idx" ON "sellers"("status", "deletedAt");

-- CreateIndex
CREATE INDEX "seller_addresses_sellerId_isPrimary_idx" ON "seller_addresses"("sellerId", "isPrimary");

-- CreateIndex
CREATE UNIQUE INDEX "seller_verifications_verificationRef_key" ON "seller_verifications"("verificationRef");

-- CreateIndex
CREATE INDEX "seller_verifications_sellerId_status_idx" ON "seller_verifications"("sellerId", "status");

-- CreateIndex
CREATE INDEX "seller_verifications_providerReferenceId_idx" ON "seller_verifications"("providerReferenceId");

-- CreateIndex
CREATE UNIQUE INDEX "verification_consents_consentRef_key" ON "verification_consents"("consentRef");

-- CreateIndex
CREATE INDEX "verification_consents_sellerId_consentedAt_idx" ON "verification_consents"("sellerId", "consentedAt");

-- CreateIndex
CREATE UNIQUE INDEX "brands_name_key" ON "brands"("name");

-- CreateIndex
CREATE UNIQUE INDEX "brands_slug_key" ON "brands"("slug");

-- CreateIndex
CREATE INDEX "brands_isActive_deletedAt_idx" ON "brands"("isActive", "deletedAt");

-- CreateIndex
CREATE INDEX "device_models_brandId_isActive_idx" ON "device_models"("brandId", "isActive");

-- CreateIndex
CREATE UNIQUE INDEX "device_models_brandId_name_storageSpec_key" ON "device_models"("brandId", "name", "storageSpec");

-- CreateIndex
CREATE UNIQUE INDEX "devices_deviceCode_key" ON "devices"("deviceCode");

-- CreateIndex
CREATE INDEX "devices_brandId_modelId_idx" ON "devices"("brandId", "modelId");

-- CreateIndex
CREATE INDEX "devices_serialNumber_idx" ON "devices"("serialNumber");

-- CreateIndex
CREATE INDEX "devices_deletedAt_idx" ON "devices"("deletedAt");

-- CreateIndex
CREATE INDEX "device_imeis_imeiNumber_recordStatus_idx" ON "device_imeis"("imeiNumber", "recordStatus");

-- CreateIndex
CREATE INDEX "device_imeis_imeiNumber_idx" ON "device_imeis"("imeiNumber");

-- CreateIndex
CREATE UNIQUE INDEX "device_imeis_deviceId_slotIndex_key" ON "device_imeis"("deviceId", "slotIndex");

-- CreateIndex
CREATE INDEX "device_images_deviceId_slot_idx" ON "device_images"("deviceId", "slot");

-- CreateIndex
CREATE UNIQUE INDEX "purchases_transactionNumber_key" ON "purchases"("transactionNumber");

-- CreateIndex
CREATE INDEX "purchases_status_purchasedAt_idx" ON "purchases"("status", "purchasedAt");

-- CreateIndex
CREATE INDEX "purchases_sellerId_purchasedAt_idx" ON "purchases"("sellerId", "purchasedAt");

-- CreateIndex
CREATE INDEX "purchases_partyId_status_idx" ON "purchases"("partyId", "status");

-- CreateIndex
CREATE INDEX "purchases_createdByUserId_purchasedAt_idx" ON "purchases"("createdByUserId", "purchasedAt");

-- CreateIndex
CREATE INDEX "purchase_items_deviceId_idx" ON "purchase_items"("deviceId");

-- CreateIndex
CREATE UNIQUE INDEX "purchase_items_purchaseId_deviceId_key" ON "purchase_items"("purchaseId", "deviceId");

-- CreateIndex
CREATE INDEX "purchase_status_history_purchaseId_createdAt_idx" ON "purchase_status_history"("purchaseId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "terms_versions_versionCode_key" ON "terms_versions"("versionCode");

-- CreateIndex
CREATE INDEX "terms_versions_isActive_idx" ON "terms_versions"("isActive");

-- CreateIndex
CREATE UNIQUE INDEX "terms_acceptances_purchaseId_key" ON "terms_acceptances"("purchaseId");

-- CreateIndex
CREATE INDEX "terms_acceptances_termsVersionId_idx" ON "terms_acceptances"("termsVersionId");

-- CreateIndex
CREATE INDEX "terms_acceptances_sellerId_idx" ON "terms_acceptances"("sellerId");

-- CreateIndex
CREATE UNIQUE INDEX "digital_signatures_signatureRef_key" ON "digital_signatures"("signatureRef");

-- CreateIndex
CREATE INDEX "digital_signatures_purchaseId_signerRole_idx" ON "digital_signatures"("purchaseId", "signerRole");

-- CreateIndex
CREATE UNIQUE INDEX "purchase_receipts_receiptNumber_key" ON "purchase_receipts"("receiptNumber");

-- CreateIndex
CREATE INDEX "purchase_receipts_purchaseId_idx" ON "purchase_receipts"("purchaseId");

-- CreateIndex
CREATE UNIQUE INDEX "delivery_challans_challanNumber_key" ON "delivery_challans"("challanNumber");

-- CreateIndex
CREATE INDEX "delivery_challans_status_dispatchedAt_idx" ON "delivery_challans"("status", "dispatchedAt");

-- CreateIndex
CREATE INDEX "delivery_challans_partyId_idx" ON "delivery_challans"("partyId");

-- CreateIndex
CREATE INDEX "delivery_challans_deletedAt_idx" ON "delivery_challans"("deletedAt");

-- CreateIndex
CREATE INDEX "challan_items_deviceId_idx" ON "challan_items"("deviceId");

-- CreateIndex
CREATE UNIQUE INDEX "challan_items_challanId_deviceId_key" ON "challan_items"("challanId", "deviceId");

-- CreateIndex
CREATE UNIQUE INDEX "document_templates_templateCode_key" ON "document_templates"("templateCode");

-- CreateIndex
CREATE INDEX "document_templates_templateType_isDefault_idx" ON "document_templates"("templateType", "isDefault");

-- CreateIndex
CREATE UNIQUE INDEX "company_settings_settingKey_key" ON "company_settings"("settingKey");

-- CreateIndex
CREATE INDEX "company_settings_category_idx" ON "company_settings"("category");

-- CreateIndex
CREATE INDEX "audit_logs_entityType_entityId_createdAt_idx" ON "audit_logs"("entityType", "entityId", "createdAt");

-- CreateIndex
CREATE INDEX "audit_logs_actorUserId_createdAt_idx" ON "audit_logs"("actorUserId", "createdAt");

-- CreateIndex
CREATE INDEX "audit_logs_action_idx" ON "audit_logs"("action");

-- CreateIndex
CREATE INDEX "notifications_recipientUserId_isRead_createdAt_idx" ON "notifications"("recipientUserId", "isRead", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "file_metadata_referenceNumber_key" ON "file_metadata"("referenceNumber");

-- CreateIndex
CREATE UNIQUE INDEX "file_metadata_storageKey_key" ON "file_metadata"("storageKey");

-- CreateIndex
CREATE INDEX "file_metadata_category_deletedAt_idx" ON "file_metadata"("category", "deletedAt");

-- CreateIndex
CREATE INDEX "file_metadata_sha256Checksum_idx" ON "file_metadata"("sha256Checksum");
