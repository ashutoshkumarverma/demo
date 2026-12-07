-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_challan_items" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "challanId" TEXT NOT NULL,
    "deviceId" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL DEFAULT 1,
    "declaredValue" DECIMAL,
    "notes" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "challan_items_challanId_fkey" FOREIGN KEY ("challanId") REFERENCES "delivery_challans" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "challan_items_deviceId_fkey" FOREIGN KEY ("deviceId") REFERENCES "devices" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
INSERT INTO "new_challan_items" ("challanId", "createdAt", "deviceId", "id", "notes", "updatedAt") SELECT "challanId", "createdAt", "deviceId", "id", "notes", "updatedAt" FROM "challan_items";
DROP TABLE "challan_items";
ALTER TABLE "new_challan_items" RENAME TO "challan_items";
CREATE INDEX "challan_items_deviceId_idx" ON "challan_items"("deviceId");
CREATE UNIQUE INDEX "challan_items_challanId_deviceId_key" ON "challan_items"("challanId", "deviceId");
CREATE TABLE "new_delivery_challans" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "challanNumber" TEXT NOT NULL,
    "verificationCode" TEXT,
    "purpose" TEXT NOT NULL,
    "documentType" TEXT NOT NULL DEFAULT 'INTER_STATE_INWARD_COURIER',
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "challanDate" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "purchaseId" TEXT,
    "purchaseReference" TEXT,
    "shipmentReference" TEXT,
    "partyId" TEXT,
    "dispatchingPartyName" TEXT NOT NULL DEFAULT '',
    "fromLocation" TEXT NOT NULL,
    "receivingPartyName" TEXT NOT NULL DEFAULT 'MAS Q TRADING',
    "toLocation" TEXT NOT NULL,
    "destinationConfirmed" BOOLEAN NOT NULL DEFAULT false,
    "transportMode" TEXT NOT NULL DEFAULT 'COURIER',
    "courierName" TEXT,
    "trackingReference" TEXT,
    "handlerName" TEXT NOT NULL,
    "handlerPhone" TEXT,
    "vehicleNumber" TEXT,
    "authorisedSignatoryName" TEXT,
    "signatureMode" TEXT NOT NULL DEFAULT 'VISUAL_SPECIMEN_IMAGE',
    "customFieldsJson" TEXT,
    "remarks" TEXT,
    "fileId" TEXT,
    "pdfSha256Checksum" TEXT,
    "templateId" TEXT,
    "createdByUserId" TEXT NOT NULL,
    "receivedByUserId" TEXT,
    "reprintCount" INTEGER NOT NULL DEFAULT 0,
    "lastReprintedAt" DATETIME,
    "lastReprintedByUserId" TEXT,
    "dispatchedAt" DATETIME,
    "receivedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    "deletedAt" DATETIME,
    CONSTRAINT "delivery_challans_purchaseId_fkey" FOREIGN KEY ("purchaseId") REFERENCES "purchases" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "delivery_challans_partyId_fkey" FOREIGN KEY ("partyId") REFERENCES "parties" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "delivery_challans_fileId_fkey" FOREIGN KEY ("fileId") REFERENCES "file_metadata" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "delivery_challans_templateId_fkey" FOREIGN KEY ("templateId") REFERENCES "document_templates" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "delivery_challans_createdByUserId_fkey" FOREIGN KEY ("createdByUserId") REFERENCES "users" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "delivery_challans_receivedByUserId_fkey" FOREIGN KEY ("receivedByUserId") REFERENCES "users" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "delivery_challans_lastReprintedByUserId_fkey" FOREIGN KEY ("lastReprintedByUserId") REFERENCES "users" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_delivery_challans" ("challanNumber", "createdAt", "createdByUserId", "deletedAt", "dispatchedAt", "fileId", "fromLocation", "handlerName", "handlerPhone", "id", "partyId", "purpose", "receivedAt", "receivedByUserId", "remarks", "status", "templateId", "toLocation", "updatedAt", "vehicleNumber") SELECT "challanNumber", "createdAt", "createdByUserId", "deletedAt", "dispatchedAt", "fileId", "fromLocation", "handlerName", "handlerPhone", "id", "partyId", "purpose", "receivedAt", "receivedByUserId", "remarks", "status", "templateId", "toLocation", "updatedAt", "vehicleNumber" FROM "delivery_challans";
DROP TABLE "delivery_challans";
ALTER TABLE "new_delivery_challans" RENAME TO "delivery_challans";
CREATE UNIQUE INDEX "delivery_challans_challanNumber_key" ON "delivery_challans"("challanNumber");
CREATE UNIQUE INDEX "delivery_challans_verificationCode_key" ON "delivery_challans"("verificationCode");
CREATE INDEX "delivery_challans_status_dispatchedAt_idx" ON "delivery_challans"("status", "dispatchedAt");
CREATE INDEX "delivery_challans_purchaseId_idx" ON "delivery_challans"("purchaseId");
CREATE INDEX "delivery_challans_documentType_status_idx" ON "delivery_challans"("documentType", "status");
CREATE INDEX "delivery_challans_partyId_idx" ON "delivery_challans"("partyId");
CREATE INDEX "delivery_challans_deletedAt_idx" ON "delivery_challans"("deletedAt");
CREATE TABLE "new_document_templates" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "templateCode" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "templateType" TEXT NOT NULL,
    "challanDocType" TEXT NOT NULL DEFAULT 'INTER_STATE_INWARD_COURIER',
    "numberingFormat" TEXT NOT NULL DEFAULT 'MQT-DC-{YYYY}{MM}{DD}-{SEQ}',
    "companyName" TEXT NOT NULL,
    "tagline" TEXT,
    "addressLine" TEXT NOT NULL,
    "taxNumber" TEXT,
    "contactPhone" TEXT,
    "contactEmail" TEXT,
    "authorisedSignatoryName" TEXT,
    "authorisedSignatoryTitle" TEXT,
    "signatureMode" TEXT NOT NULL DEFAULT 'VISUAL_SPECIMEN_IMAGE',
    "footerText" TEXT,
    "complianceNotice" TEXT,
    "fieldConfigJson" TEXT,
    "logoFileId" TEXT,
    "stampFileId" TEXT,
    "letterheadFileId" TEXT,
    "signatureFileId" TEXT,
    "isDefault" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    "deletedAt" DATETIME,
    CONSTRAINT "document_templates_logoFileId_fkey" FOREIGN KEY ("logoFileId") REFERENCES "file_metadata" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "document_templates_stampFileId_fkey" FOREIGN KEY ("stampFileId") REFERENCES "file_metadata" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "document_templates_letterheadFileId_fkey" FOREIGN KEY ("letterheadFileId") REFERENCES "file_metadata" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "document_templates_signatureFileId_fkey" FOREIGN KEY ("signatureFileId") REFERENCES "file_metadata" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_document_templates" ("addressLine", "companyName", "contactEmail", "contactPhone", "createdAt", "deletedAt", "footerText", "id", "isDefault", "logoFileId", "name", "stampFileId", "tagline", "taxNumber", "templateCode", "templateType", "updatedAt") SELECT "addressLine", "companyName", "contactEmail", "contactPhone", "createdAt", "deletedAt", "footerText", "id", "isDefault", "logoFileId", "name", "stampFileId", "tagline", "taxNumber", "templateCode", "templateType", "updatedAt" FROM "document_templates";
DROP TABLE "document_templates";
ALTER TABLE "new_document_templates" RENAME TO "document_templates";
CREATE UNIQUE INDEX "document_templates_templateCode_key" ON "document_templates"("templateCode");
CREATE INDEX "document_templates_templateType_isDefault_idx" ON "document_templates"("templateType", "isDefault");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;
