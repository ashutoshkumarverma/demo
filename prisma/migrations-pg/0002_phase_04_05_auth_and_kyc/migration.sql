-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "public"."UserStatus" AS ENUM ('PENDING_APPROVAL', 'ACTIVE', 'SUSPENDED', 'DEACTIVATED');

-- CreateEnum
CREATE TYPE "public"."PartyType" AS ENUM ('INDIVIDUAL', 'DEALER', 'BUSINESS', 'INTERNAL_BRANCH');

-- CreateEnum
CREATE TYPE "public"."SellerType" AS ENUM ('INDIVIDUAL', 'DEALER', 'BUSINESS', 'OTHER_AUTHORISED');

-- CreateEnum
CREATE TYPE "public"."SellerStatus" AS ENUM ('ACTIVE', 'BLOCKED', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "public"."AddressType" AS ENUM ('RESIDENTIAL', 'BUSINESS', 'PICKUP', 'BILLING');

-- CreateEnum
CREATE TYPE "public"."VerificationProvider" AS ENUM ('DIGILOCKER', 'APPROVED_KYC_PARTNER', 'SANDBOX_TEST_ADAPTER', 'OFFICIALLY_ACCEPTED_ALT_ID');

-- CreateEnum
CREATE TYPE "public"."VerificationStatus" AS ENUM ('NOT_STARTED', 'PENDING', 'VERIFIED', 'FAILED', 'EXPIRED', 'MANUAL_REVIEW_REQUIRED');

-- CreateEnum
CREATE TYPE "public"."ConditionGrade" AS ENUM ('GRADE_A_MINT', 'GRADE_B_GOOD', 'GRADE_C_FAIR', 'GRADE_D_DAMAGED');

-- CreateEnum
CREATE TYPE "public"."ImeiRecordStatus" AS ENUM ('ACTIVE_INVENTORY', 'DISPATCHED', 'VOIDED', 'HISTORICAL_REPURCHASE');

-- CreateEnum
CREATE TYPE "public"."DuplicateDisposition" AS ENUM ('CLEAR', 'INTRA_PURCHASE_DUPLICATE', 'ACTIVE_DUPLICATE', 'HISTORICAL_VOIDED', 'LEGITIMATE_MULTI_RECORD');

-- CreateEnum
CREATE TYPE "public"."DeviceImageSlot" AS ENUM ('FRONT_SCREEN', 'BACK_PANEL', 'SIDES_FRAME', 'IMEI_SCREEN', 'DAMAGE_CLOSEUP', 'ACCESSORIES_BOX');

-- CreateEnum
CREATE TYPE "public"."PurchaseStatus" AS ENUM ('DRAFT', 'PENDING_APPROVAL', 'COMPLETED', 'REJECTED', 'VOIDED');

-- CreateEnum
CREATE TYPE "public"."PaymentMethod" AS ENUM ('CASH', 'UPI', 'BANK_TRANSFER', 'CHEQUE', 'CREDIT_ADJUSTMENT');

-- CreateEnum
CREATE TYPE "public"."SignerRole" AS ENUM ('SELLER', 'EMPLOYEE', 'WITNESS', 'ADMIN');

-- CreateEnum
CREATE TYPE "public"."ChallanPurpose" AS ENUM ('DEALER_PICKUP', 'BRANCH_TRANSFER', 'WAREHOUSE_INWARD', 'REPAIR_TRANSIT');

-- CreateEnum
CREATE TYPE "public"."ChallanStatus" AS ENUM ('DRAFT', 'DISPATCHED', 'RECEIVED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "public"."DocumentTemplateType" AS ENUM ('PURCHASE_RECEIPT', 'DELIVERY_CHALLAN');

-- CreateEnum
CREATE TYPE "public"."FileCategory" AS ENUM ('KYC_DOCUMENT', 'SELLER_PHOTO', 'DEVICE_IMAGE', 'SIGNATURE_PNG', 'PURCHASE_RECEIPT_PDF', 'DELIVERY_CHALLAN_PDF', 'COMPANY_LOGO', 'COMPANY_STAMP', 'BACKUP_ARCHIVE');

-- CreateEnum
CREATE TYPE "public"."NotificationSeverity" AS ENUM ('INFO', 'WARNING', 'ACTION_REQUIRED', 'CRITICAL');

-- CreateTable
CREATE TABLE "public"."users" (
    "id" TEXT NOT NULL,
    "employeeCode" TEXT NOT NULL,
    "fullName" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "branchName" TEXT NOT NULL DEFAULT 'Head Office',
    "maxPurchaseLimit" DECIMAL(14,2) NOT NULL DEFAULT 50000.00,
    "status" "public"."UserStatus" NOT NULL DEFAULT 'PENDING_APPROVAL',
    "tokenVersion" INTEGER NOT NULL DEFAULT 1,
    "failedLoginCount" INTEGER NOT NULL DEFAULT 0,
    "lockedUntil" TIMESTAMPTZ(3),
    "lastLoginAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    "deletedAt" TIMESTAMPTZ(3),

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."user_sessions" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "tokenFamilyId" TEXT NOT NULL,
    "refreshTokenHash" TEXT NOT NULL,
    "replacedBySessionId" TEXT,
    "revokedAt" TIMESTAMPTZ(3),
    "revokedReason" TEXT,
    "userAgent" TEXT,
    "ipAddress" TEXT,
    "expiresAt" TIMESTAMPTZ(3) NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "user_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."password_reset_tokens" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMPTZ(3) NOT NULL,
    "usedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "password_reset_tokens_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."roles" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "isSystem" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    "deletedAt" TIMESTAMPTZ(3),

    CONSTRAINT "roles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."permissions" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "module" TEXT NOT NULL,
    "description" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "permissions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."user_roles" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "roleId" TEXT NOT NULL,
    "assignedByUserId" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "user_roles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."role_permissions" (
    "id" TEXT NOT NULL,
    "roleId" TEXT NOT NULL,
    "permissionId" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "role_permissions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."parties" (
    "id" TEXT NOT NULL,
    "partyCode" TEXT NOT NULL,
    "partyType" "public"."PartyType" NOT NULL,
    "legalName" TEXT NOT NULL,
    "tradeName" TEXT,
    "primaryPhone" TEXT NOT NULL,
    "email" TEXT,
    "taxNumber" TEXT,
    "isBlocked" BOOLEAN NOT NULL DEFAULT false,
    "notes" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    "deletedAt" TIMESTAMPTZ(3),

    CONSTRAINT "parties_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."sellers" (
    "id" TEXT NOT NULL,
    "sellerCode" TEXT NOT NULL,
    "partyId" TEXT,
    "sellerType" "public"."SellerType" NOT NULL,
    "classificationNotes" TEXT,
    "fullName" TEXT NOT NULL,
    "businessName" TEXT,
    "primaryPhone" TEXT NOT NULL,
    "secondaryPhone" TEXT,
    "email" TEXT,
    "payoutMethod" "public"."PaymentMethod",
    "payoutAccountMasked" TEXT,
    "status" "public"."SellerStatus" NOT NULL DEFAULT 'ACTIVE',
    "blockReason" TEXT,
    "retentionUntil" TIMESTAMPTZ(3),
    "createdByUserId" TEXT,
    "updatedByUserId" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    "deletedAt" TIMESTAMPTZ(3),

    CONSTRAINT "sellers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."seller_addresses" (
    "id" TEXT NOT NULL,
    "sellerId" TEXT NOT NULL,
    "addressType" "public"."AddressType" NOT NULL DEFAULT 'RESIDENTIAL',
    "line1" TEXT NOT NULL,
    "line2" TEXT,
    "city" TEXT NOT NULL,
    "state" TEXT NOT NULL,
    "postalCode" TEXT,
    "country" TEXT NOT NULL DEFAULT 'India',
    "isPrimary" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    "deletedAt" TIMESTAMPTZ(3),

    CONSTRAINT "seller_addresses_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."seller_verifications" (
    "id" TEXT NOT NULL,
    "verificationRef" TEXT NOT NULL,
    "sellerId" TEXT NOT NULL,
    "documentType" TEXT NOT NULL,
    "verificationProvider" "public"."VerificationProvider" NOT NULL DEFAULT 'SANDBOX_TEST_ADAPTER',
    "providerReferenceId" TEXT,
    "maskedIdentifier" TEXT NOT NULL,
    "isSandboxVerification" BOOLEAN NOT NULL DEFAULT false,
    "providerPayloadSummary" TEXT,
    "frontFileId" TEXT,
    "backFileId" TEXT,
    "selfieFileId" TEXT,
    "status" "public"."VerificationStatus" NOT NULL DEFAULT 'NOT_STARTED',
    "rejectionReason" TEXT,
    "verifiedByUserId" TEXT,
    "initiatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "verifiedAt" TIMESTAMPTZ(3),
    "expiresAt" TIMESTAMPTZ(3),
    "retentionUntil" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "seller_verifications_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."verification_consents" (
    "id" TEXT NOT NULL,
    "consentRef" TEXT NOT NULL,
    "sellerId" TEXT NOT NULL,
    "verificationId" TEXT,
    "purpose" TEXT NOT NULL,
    "consentText" TEXT NOT NULL,
    "consentAccepted" BOOLEAN NOT NULL DEFAULT true,
    "capturedIp" TEXT,
    "capturedDevice" TEXT,
    "consentedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "verification_consents_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."brands" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    "deletedAt" TIMESTAMPTZ(3),

    CONSTRAINT "brands_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."device_models" (
    "id" TEXT NOT NULL,
    "brandId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "modelNumber" TEXT,
    "storageSpec" TEXT NOT NULL,
    "ramSpec" TEXT,
    "supportsDualSim" BOOLEAN NOT NULL DEFAULT true,
    "referencePriceA" DECIMAL(14,2),
    "referencePriceB" DECIMAL(14,2),
    "referencePriceC" DECIMAL(14,2),
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    "deletedAt" TIMESTAMPTZ(3),

    CONSTRAINT "device_models_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."devices" (
    "id" TEXT NOT NULL,
    "deviceCode" TEXT NOT NULL,
    "brandId" TEXT NOT NULL,
    "modelId" TEXT NOT NULL,
    "color" TEXT,
    "serialNumber" TEXT,
    "conditionGrade" "public"."ConditionGrade" NOT NULL,
    "functionalChecks" TEXT NOT NULL,
    "accessoriesIncluded" TEXT,
    "notes" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    "deletedAt" TIMESTAMPTZ(3),

    CONSTRAINT "devices_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."device_imeis" (
    "id" TEXT NOT NULL,
    "deviceId" TEXT NOT NULL,
    "slotIndex" INTEGER NOT NULL DEFAULT 1,
    "imeiNumber" TEXT NOT NULL,
    "isValidLuhn" BOOLEAN NOT NULL DEFAULT true,
    "isPrimary" BOOLEAN NOT NULL DEFAULT false,
    "recordStatus" "public"."ImeiRecordStatus" NOT NULL DEFAULT 'ACTIVE_INVENTORY',
    "duplicateDisposition" "public"."DuplicateDisposition" NOT NULL DEFAULT 'CLEAR',
    "overrideReason" TEXT,
    "overrideApprovedById" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "device_imeis_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."device_images" (
    "id" TEXT NOT NULL,
    "deviceId" TEXT NOT NULL,
    "fileId" TEXT NOT NULL,
    "slot" "public"."DeviceImageSlot" NOT NULL,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "device_images_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."purchases" (
    "id" TEXT NOT NULL,
    "transactionNumber" TEXT NOT NULL,
    "sellerId" TEXT NOT NULL,
    "partyId" TEXT,
    "createdByUserId" TEXT NOT NULL,
    "approvedByUserId" TEXT,
    "branchName" TEXT NOT NULL DEFAULT 'Head Office',
    "status" "public"."PurchaseStatus" NOT NULL DEFAULT 'DRAFT',
    "currencyCode" TEXT NOT NULL DEFAULT 'INR',
    "subtotalAmount" DECIMAL(14,2) NOT NULL DEFAULT 0.00,
    "taxAmount" DECIMAL(14,2) NOT NULL DEFAULT 0.00,
    "totalAmount" DECIMAL(14,2) NOT NULL DEFAULT 0.00,
    "paymentMethod" "public"."PaymentMethod" NOT NULL DEFAULT 'CASH',
    "paymentReference" TEXT,
    "remarks" TEXT,
    "purchasedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "approvedAt" TIMESTAMPTZ(3),
    "voidedAt" TIMESTAMPTZ(3),
    "voidReason" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "purchases_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."purchase_items" (
    "id" TEXT NOT NULL,
    "purchaseId" TEXT NOT NULL,
    "deviceId" TEXT NOT NULL,
    "agreedUnitPrice" DECIMAL(14,2) NOT NULL,
    "itemRemarks" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "purchase_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."purchase_status_history" (
    "id" TEXT NOT NULL,
    "purchaseId" TEXT NOT NULL,
    "fromStatus" "public"."PurchaseStatus",
    "toStatus" "public"."PurchaseStatus" NOT NULL,
    "changedByUserId" TEXT NOT NULL,
    "reason" TEXT,
    "metadataJson" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "purchase_status_history_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."terms_versions" (
    "id" TEXT NOT NULL,
    "versionCode" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "contentHash" TEXT NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT false,
    "publishedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "terms_versions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."terms_acceptances" (
    "id" TEXT NOT NULL,
    "purchaseId" TEXT NOT NULL,
    "sellerId" TEXT NOT NULL,
    "termsVersionId" TEXT NOT NULL,
    "acceptedByName" TEXT NOT NULL,
    "snapshotHash" TEXT NOT NULL,
    "ipAddress" TEXT,
    "deviceInfo" TEXT,
    "acceptedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "terms_acceptances_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."digital_signatures" (
    "id" TEXT NOT NULL,
    "signatureRef" TEXT NOT NULL,
    "purchaseId" TEXT NOT NULL,
    "signerRole" "public"."SignerRole" NOT NULL,
    "signerName" TEXT NOT NULL,
    "fileId" TEXT NOT NULL,
    "signedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "digital_signatures_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."purchase_receipts" (
    "id" TEXT NOT NULL,
    "receiptNumber" TEXT NOT NULL,
    "purchaseId" TEXT NOT NULL,
    "fileId" TEXT NOT NULL,
    "templateId" TEXT,
    "generatedByUserId" TEXT NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "generatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "purchase_receipts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."delivery_challans" (
    "id" TEXT NOT NULL,
    "challanNumber" TEXT NOT NULL,
    "purpose" "public"."ChallanPurpose" NOT NULL,
    "status" "public"."ChallanStatus" NOT NULL DEFAULT 'DRAFT',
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
    "dispatchedAt" TIMESTAMPTZ(3),
    "receivedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    "deletedAt" TIMESTAMPTZ(3),

    CONSTRAINT "delivery_challans_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."challan_items" (
    "id" TEXT NOT NULL,
    "challanId" TEXT NOT NULL,
    "deviceId" TEXT NOT NULL,
    "notes" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "challan_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."document_templates" (
    "id" TEXT NOT NULL,
    "templateCode" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "templateType" "public"."DocumentTemplateType" NOT NULL,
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
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    "deletedAt" TIMESTAMPTZ(3),

    CONSTRAINT "document_templates_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."company_settings" (
    "id" TEXT NOT NULL,
    "settingKey" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "settingValueJson" TEXT NOT NULL,
    "description" TEXT,
    "updatedByUserId" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "company_settings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."audit_logs" (
    "id" TEXT NOT NULL,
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
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "audit_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."notifications" (
    "id" TEXT NOT NULL,
    "recipientUserId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "severity" "public"."NotificationSeverity" NOT NULL DEFAULT 'INFO',
    "title" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "entityType" TEXT,
    "entityId" TEXT,
    "isRead" BOOLEAN NOT NULL DEFAULT false,
    "readAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "notifications_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."file_metadata" (
    "id" TEXT NOT NULL,
    "referenceNumber" TEXT NOT NULL,
    "category" "public"."FileCategory" NOT NULL,
    "storageDriver" TEXT NOT NULL DEFAULT 'local',
    "storageKey" TEXT NOT NULL,
    "originalName" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "sha256Checksum" TEXT NOT NULL,
    "uploadedByUserId" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    "deletedAt" TIMESTAMPTZ(3),

    CONSTRAINT "file_metadata_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "users_employeeCode_key" ON "public"."users"("employeeCode");

-- CreateIndex
CREATE UNIQUE INDEX "users_email_key" ON "public"."users"("email");

-- CreateIndex
CREATE UNIQUE INDEX "users_phone_key" ON "public"."users"("phone");

-- CreateIndex
CREATE INDEX "users_status_deletedAt_idx" ON "public"."users"("status", "deletedAt");

-- CreateIndex
CREATE INDEX "users_branchName_idx" ON "public"."users"("branchName");

-- CreateIndex
CREATE UNIQUE INDEX "user_sessions_refreshTokenHash_key" ON "public"."user_sessions"("refreshTokenHash");

-- CreateIndex
CREATE INDEX "user_sessions_userId_revokedAt_idx" ON "public"."user_sessions"("userId", "revokedAt");

-- CreateIndex
CREATE INDEX "user_sessions_tokenFamilyId_idx" ON "public"."user_sessions"("tokenFamilyId");

-- CreateIndex
CREATE UNIQUE INDEX "password_reset_tokens_tokenHash_key" ON "public"."password_reset_tokens"("tokenHash");

-- CreateIndex
CREATE INDEX "password_reset_tokens_userId_expiresAt_idx" ON "public"."password_reset_tokens"("userId", "expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "roles_code_key" ON "public"."roles"("code");

-- CreateIndex
CREATE UNIQUE INDEX "permissions_code_key" ON "public"."permissions"("code");

-- CreateIndex
CREATE INDEX "permissions_module_idx" ON "public"."permissions"("module");

-- CreateIndex
CREATE INDEX "user_roles_roleId_idx" ON "public"."user_roles"("roleId");

-- CreateIndex
CREATE UNIQUE INDEX "user_roles_userId_roleId_key" ON "public"."user_roles"("userId", "roleId");

-- CreateIndex
CREATE INDEX "role_permissions_permissionId_idx" ON "public"."role_permissions"("permissionId");

-- CreateIndex
CREATE UNIQUE INDEX "role_permissions_roleId_permissionId_key" ON "public"."role_permissions"("roleId", "permissionId");

-- CreateIndex
CREATE UNIQUE INDEX "parties_partyCode_key" ON "public"."parties"("partyCode");

-- CreateIndex
CREATE INDEX "parties_primaryPhone_idx" ON "public"."parties"("primaryPhone");

-- CreateIndex
CREATE INDEX "parties_partyType_isBlocked_idx" ON "public"."parties"("partyType", "isBlocked");

-- CreateIndex
CREATE UNIQUE INDEX "sellers_sellerCode_key" ON "public"."sellers"("sellerCode");

-- CreateIndex
CREATE UNIQUE INDEX "sellers_primaryPhone_key" ON "public"."sellers"("primaryPhone");

-- CreateIndex
CREATE INDEX "sellers_fullName_idx" ON "public"."sellers"("fullName");

-- CreateIndex
CREATE INDEX "sellers_partyId_idx" ON "public"."sellers"("partyId");

-- CreateIndex
CREATE INDEX "sellers_status_deletedAt_idx" ON "public"."sellers"("status", "deletedAt");

-- CreateIndex
CREATE INDEX "seller_addresses_sellerId_isPrimary_idx" ON "public"."seller_addresses"("sellerId", "isPrimary");

-- CreateIndex
CREATE UNIQUE INDEX "seller_verifications_verificationRef_key" ON "public"."seller_verifications"("verificationRef");

-- CreateIndex
CREATE INDEX "seller_verifications_sellerId_status_idx" ON "public"."seller_verifications"("sellerId", "status");

-- CreateIndex
CREATE INDEX "seller_verifications_providerReferenceId_idx" ON "public"."seller_verifications"("providerReferenceId");

-- CreateIndex
CREATE UNIQUE INDEX "verification_consents_consentRef_key" ON "public"."verification_consents"("consentRef");

-- CreateIndex
CREATE INDEX "verification_consents_sellerId_consentedAt_idx" ON "public"."verification_consents"("sellerId", "consentedAt");

-- CreateIndex
CREATE UNIQUE INDEX "brands_name_key" ON "public"."brands"("name");

-- CreateIndex
CREATE UNIQUE INDEX "brands_slug_key" ON "public"."brands"("slug");

-- CreateIndex
CREATE INDEX "brands_isActive_deletedAt_idx" ON "public"."brands"("isActive", "deletedAt");

-- CreateIndex
CREATE INDEX "device_models_brandId_isActive_idx" ON "public"."device_models"("brandId", "isActive");

-- CreateIndex
CREATE UNIQUE INDEX "device_models_brandId_name_storageSpec_key" ON "public"."device_models"("brandId", "name", "storageSpec");

-- CreateIndex
CREATE UNIQUE INDEX "devices_deviceCode_key" ON "public"."devices"("deviceCode");

-- CreateIndex
CREATE INDEX "devices_brandId_modelId_idx" ON "public"."devices"("brandId", "modelId");

-- CreateIndex
CREATE INDEX "devices_serialNumber_idx" ON "public"."devices"("serialNumber");

-- CreateIndex
CREATE INDEX "devices_deletedAt_idx" ON "public"."devices"("deletedAt");

-- CreateIndex
CREATE INDEX "device_imeis_imeiNumber_recordStatus_idx" ON "public"."device_imeis"("imeiNumber", "recordStatus");

-- CreateIndex
CREATE INDEX "device_imeis_imeiNumber_idx" ON "public"."device_imeis"("imeiNumber");

-- CreateIndex
CREATE UNIQUE INDEX "device_imeis_deviceId_slotIndex_key" ON "public"."device_imeis"("deviceId", "slotIndex");

-- CreateIndex
CREATE INDEX "device_images_deviceId_slot_idx" ON "public"."device_images"("deviceId", "slot");

-- CreateIndex
CREATE UNIQUE INDEX "purchases_transactionNumber_key" ON "public"."purchases"("transactionNumber");

-- CreateIndex
CREATE INDEX "purchases_status_purchasedAt_idx" ON "public"."purchases"("status", "purchasedAt");

-- CreateIndex
CREATE INDEX "purchases_sellerId_purchasedAt_idx" ON "public"."purchases"("sellerId", "purchasedAt");

-- CreateIndex
CREATE INDEX "purchases_partyId_status_idx" ON "public"."purchases"("partyId", "status");

-- CreateIndex
CREATE INDEX "purchases_createdByUserId_purchasedAt_idx" ON "public"."purchases"("createdByUserId", "purchasedAt");

-- CreateIndex
CREATE INDEX "purchase_items_deviceId_idx" ON "public"."purchase_items"("deviceId");

-- CreateIndex
CREATE UNIQUE INDEX "purchase_items_purchaseId_deviceId_key" ON "public"."purchase_items"("purchaseId", "deviceId");

-- CreateIndex
CREATE INDEX "purchase_status_history_purchaseId_createdAt_idx" ON "public"."purchase_status_history"("purchaseId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "terms_versions_versionCode_key" ON "public"."terms_versions"("versionCode");

-- CreateIndex
CREATE INDEX "terms_versions_isActive_idx" ON "public"."terms_versions"("isActive");

-- CreateIndex
CREATE UNIQUE INDEX "terms_acceptances_purchaseId_key" ON "public"."terms_acceptances"("purchaseId");

-- CreateIndex
CREATE INDEX "terms_acceptances_termsVersionId_idx" ON "public"."terms_acceptances"("termsVersionId");

-- CreateIndex
CREATE INDEX "terms_acceptances_sellerId_idx" ON "public"."terms_acceptances"("sellerId");

-- CreateIndex
CREATE UNIQUE INDEX "digital_signatures_signatureRef_key" ON "public"."digital_signatures"("signatureRef");

-- CreateIndex
CREATE INDEX "digital_signatures_purchaseId_signerRole_idx" ON "public"."digital_signatures"("purchaseId", "signerRole");

-- CreateIndex
CREATE UNIQUE INDEX "purchase_receipts_receiptNumber_key" ON "public"."purchase_receipts"("receiptNumber");

-- CreateIndex
CREATE INDEX "purchase_receipts_purchaseId_idx" ON "public"."purchase_receipts"("purchaseId");

-- CreateIndex
CREATE UNIQUE INDEX "delivery_challans_challanNumber_key" ON "public"."delivery_challans"("challanNumber");

-- CreateIndex
CREATE INDEX "delivery_challans_status_dispatchedAt_idx" ON "public"."delivery_challans"("status", "dispatchedAt");

-- CreateIndex
CREATE INDEX "delivery_challans_partyId_idx" ON "public"."delivery_challans"("partyId");

-- CreateIndex
CREATE INDEX "delivery_challans_deletedAt_idx" ON "public"."delivery_challans"("deletedAt");

-- CreateIndex
CREATE INDEX "challan_items_deviceId_idx" ON "public"."challan_items"("deviceId");

-- CreateIndex
CREATE UNIQUE INDEX "challan_items_challanId_deviceId_key" ON "public"."challan_items"("challanId", "deviceId");

-- CreateIndex
CREATE UNIQUE INDEX "document_templates_templateCode_key" ON "public"."document_templates"("templateCode");

-- CreateIndex
CREATE INDEX "document_templates_templateType_isDefault_idx" ON "public"."document_templates"("templateType", "isDefault");

-- CreateIndex
CREATE UNIQUE INDEX "company_settings_settingKey_key" ON "public"."company_settings"("settingKey");

-- CreateIndex
CREATE INDEX "company_settings_category_idx" ON "public"."company_settings"("category");

-- CreateIndex
CREATE INDEX "audit_logs_entityType_entityId_createdAt_idx" ON "public"."audit_logs"("entityType", "entityId", "createdAt");

-- CreateIndex
CREATE INDEX "audit_logs_actorUserId_createdAt_idx" ON "public"."audit_logs"("actorUserId", "createdAt");

-- CreateIndex
CREATE INDEX "audit_logs_action_idx" ON "public"."audit_logs"("action");

-- CreateIndex
CREATE INDEX "notifications_recipientUserId_isRead_createdAt_idx" ON "public"."notifications"("recipientUserId", "isRead", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "file_metadata_referenceNumber_key" ON "public"."file_metadata"("referenceNumber");

-- CreateIndex
CREATE UNIQUE INDEX "file_metadata_storageKey_key" ON "public"."file_metadata"("storageKey");

-- CreateIndex
CREATE INDEX "file_metadata_category_deletedAt_idx" ON "public"."file_metadata"("category", "deletedAt");

-- CreateIndex
CREATE INDEX "file_metadata_sha256Checksum_idx" ON "public"."file_metadata"("sha256Checksum");

-- AddForeignKey
ALTER TABLE "public"."user_sessions" ADD CONSTRAINT "user_sessions_userId_fkey" FOREIGN KEY ("userId") REFERENCES "public"."users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."password_reset_tokens" ADD CONSTRAINT "password_reset_tokens_userId_fkey" FOREIGN KEY ("userId") REFERENCES "public"."users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."user_roles" ADD CONSTRAINT "user_roles_userId_fkey" FOREIGN KEY ("userId") REFERENCES "public"."users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."user_roles" ADD CONSTRAINT "user_roles_roleId_fkey" FOREIGN KEY ("roleId") REFERENCES "public"."roles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."user_roles" ADD CONSTRAINT "user_roles_assignedByUserId_fkey" FOREIGN KEY ("assignedByUserId") REFERENCES "public"."users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."role_permissions" ADD CONSTRAINT "role_permissions_roleId_fkey" FOREIGN KEY ("roleId") REFERENCES "public"."roles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."role_permissions" ADD CONSTRAINT "role_permissions_permissionId_fkey" FOREIGN KEY ("permissionId") REFERENCES "public"."permissions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."sellers" ADD CONSTRAINT "sellers_partyId_fkey" FOREIGN KEY ("partyId") REFERENCES "public"."parties"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."sellers" ADD CONSTRAINT "sellers_createdByUserId_fkey" FOREIGN KEY ("createdByUserId") REFERENCES "public"."users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."sellers" ADD CONSTRAINT "sellers_updatedByUserId_fkey" FOREIGN KEY ("updatedByUserId") REFERENCES "public"."users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."seller_addresses" ADD CONSTRAINT "seller_addresses_sellerId_fkey" FOREIGN KEY ("sellerId") REFERENCES "public"."sellers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."seller_verifications" ADD CONSTRAINT "seller_verifications_sellerId_fkey" FOREIGN KEY ("sellerId") REFERENCES "public"."sellers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."seller_verifications" ADD CONSTRAINT "seller_verifications_verifiedByUserId_fkey" FOREIGN KEY ("verifiedByUserId") REFERENCES "public"."users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."seller_verifications" ADD CONSTRAINT "seller_verifications_frontFileId_fkey" FOREIGN KEY ("frontFileId") REFERENCES "public"."file_metadata"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."seller_verifications" ADD CONSTRAINT "seller_verifications_backFileId_fkey" FOREIGN KEY ("backFileId") REFERENCES "public"."file_metadata"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."seller_verifications" ADD CONSTRAINT "seller_verifications_selfieFileId_fkey" FOREIGN KEY ("selfieFileId") REFERENCES "public"."file_metadata"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."verification_consents" ADD CONSTRAINT "verification_consents_sellerId_fkey" FOREIGN KEY ("sellerId") REFERENCES "public"."sellers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."verification_consents" ADD CONSTRAINT "verification_consents_verificationId_fkey" FOREIGN KEY ("verificationId") REFERENCES "public"."seller_verifications"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."device_models" ADD CONSTRAINT "device_models_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "public"."brands"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."devices" ADD CONSTRAINT "devices_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "public"."brands"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."devices" ADD CONSTRAINT "devices_modelId_fkey" FOREIGN KEY ("modelId") REFERENCES "public"."device_models"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."device_imeis" ADD CONSTRAINT "device_imeis_deviceId_fkey" FOREIGN KEY ("deviceId") REFERENCES "public"."devices"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."device_imeis" ADD CONSTRAINT "device_imeis_overrideApprovedById_fkey" FOREIGN KEY ("overrideApprovedById") REFERENCES "public"."users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."device_images" ADD CONSTRAINT "device_images_deviceId_fkey" FOREIGN KEY ("deviceId") REFERENCES "public"."devices"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."device_images" ADD CONSTRAINT "device_images_fileId_fkey" FOREIGN KEY ("fileId") REFERENCES "public"."file_metadata"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."purchases" ADD CONSTRAINT "purchases_sellerId_fkey" FOREIGN KEY ("sellerId") REFERENCES "public"."sellers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."purchases" ADD CONSTRAINT "purchases_partyId_fkey" FOREIGN KEY ("partyId") REFERENCES "public"."parties"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."purchases" ADD CONSTRAINT "purchases_createdByUserId_fkey" FOREIGN KEY ("createdByUserId") REFERENCES "public"."users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."purchases" ADD CONSTRAINT "purchases_approvedByUserId_fkey" FOREIGN KEY ("approvedByUserId") REFERENCES "public"."users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."purchase_items" ADD CONSTRAINT "purchase_items_purchaseId_fkey" FOREIGN KEY ("purchaseId") REFERENCES "public"."purchases"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."purchase_items" ADD CONSTRAINT "purchase_items_deviceId_fkey" FOREIGN KEY ("deviceId") REFERENCES "public"."devices"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."purchase_status_history" ADD CONSTRAINT "purchase_status_history_purchaseId_fkey" FOREIGN KEY ("purchaseId") REFERENCES "public"."purchases"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."purchase_status_history" ADD CONSTRAINT "purchase_status_history_changedByUserId_fkey" FOREIGN KEY ("changedByUserId") REFERENCES "public"."users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."terms_acceptances" ADD CONSTRAINT "terms_acceptances_purchaseId_fkey" FOREIGN KEY ("purchaseId") REFERENCES "public"."purchases"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."terms_acceptances" ADD CONSTRAINT "terms_acceptances_sellerId_fkey" FOREIGN KEY ("sellerId") REFERENCES "public"."sellers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."terms_acceptances" ADD CONSTRAINT "terms_acceptances_termsVersionId_fkey" FOREIGN KEY ("termsVersionId") REFERENCES "public"."terms_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."digital_signatures" ADD CONSTRAINT "digital_signatures_purchaseId_fkey" FOREIGN KEY ("purchaseId") REFERENCES "public"."purchases"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."digital_signatures" ADD CONSTRAINT "digital_signatures_fileId_fkey" FOREIGN KEY ("fileId") REFERENCES "public"."file_metadata"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."purchase_receipts" ADD CONSTRAINT "purchase_receipts_purchaseId_fkey" FOREIGN KEY ("purchaseId") REFERENCES "public"."purchases"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."purchase_receipts" ADD CONSTRAINT "purchase_receipts_fileId_fkey" FOREIGN KEY ("fileId") REFERENCES "public"."file_metadata"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."purchase_receipts" ADD CONSTRAINT "purchase_receipts_templateId_fkey" FOREIGN KEY ("templateId") REFERENCES "public"."document_templates"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."purchase_receipts" ADD CONSTRAINT "purchase_receipts_generatedByUserId_fkey" FOREIGN KEY ("generatedByUserId") REFERENCES "public"."users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."delivery_challans" ADD CONSTRAINT "delivery_challans_partyId_fkey" FOREIGN KEY ("partyId") REFERENCES "public"."parties"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."delivery_challans" ADD CONSTRAINT "delivery_challans_fileId_fkey" FOREIGN KEY ("fileId") REFERENCES "public"."file_metadata"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."delivery_challans" ADD CONSTRAINT "delivery_challans_templateId_fkey" FOREIGN KEY ("templateId") REFERENCES "public"."document_templates"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."delivery_challans" ADD CONSTRAINT "delivery_challans_createdByUserId_fkey" FOREIGN KEY ("createdByUserId") REFERENCES "public"."users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."delivery_challans" ADD CONSTRAINT "delivery_challans_receivedByUserId_fkey" FOREIGN KEY ("receivedByUserId") REFERENCES "public"."users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."challan_items" ADD CONSTRAINT "challan_items_challanId_fkey" FOREIGN KEY ("challanId") REFERENCES "public"."delivery_challans"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."challan_items" ADD CONSTRAINT "challan_items_deviceId_fkey" FOREIGN KEY ("deviceId") REFERENCES "public"."devices"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."document_templates" ADD CONSTRAINT "document_templates_logoFileId_fkey" FOREIGN KEY ("logoFileId") REFERENCES "public"."file_metadata"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."document_templates" ADD CONSTRAINT "document_templates_stampFileId_fkey" FOREIGN KEY ("stampFileId") REFERENCES "public"."file_metadata"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."company_settings" ADD CONSTRAINT "company_settings_updatedByUserId_fkey" FOREIGN KEY ("updatedByUserId") REFERENCES "public"."users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."audit_logs" ADD CONSTRAINT "audit_logs_actorUserId_fkey" FOREIGN KEY ("actorUserId") REFERENCES "public"."users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."notifications" ADD CONSTRAINT "notifications_recipientUserId_fkey" FOREIGN KEY ("recipientUserId") REFERENCES "public"."users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."file_metadata" ADD CONSTRAINT "file_metadata_uploadedByUserId_fkey" FOREIGN KEY ("uploadedByUserId") REFERENCES "public"."users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

