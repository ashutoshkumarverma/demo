-- MAS Q TRADING PostgreSQL Parity Migration — Phase 09 (Delivery Challan Generation & Configurable Letterhead Templates)

ALTER TYPE "ChallanPurpose" ADD VALUE IF NOT EXISTS 'INTER_STATE_INWARD_COURIER';
ALTER TYPE "ChallanPurpose" ADD VALUE IF NOT EXISTS 'RETURN_DISPATCH';
ALTER TYPE "FileCategory" ADD VALUE IF NOT EXISTS 'LETTERHEAD_ASSET';

ALTER TABLE "delivery_challans"
  ADD COLUMN "verificationCode" TEXT,
  ADD COLUMN "documentType" TEXT NOT NULL DEFAULT 'INTER_STATE_INWARD_COURIER',
  ADD COLUMN "challanDate" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  ADD COLUMN "purchaseId" TEXT,
  ADD COLUMN "purchaseReference" TEXT,
  ADD COLUMN "shipmentReference" TEXT,
  ADD COLUMN "dispatchingPartyName" TEXT NOT NULL DEFAULT '',
  ADD COLUMN "receivingPartyName" TEXT NOT NULL DEFAULT 'MAS Q TRADING',
  ADD COLUMN "destinationConfirmed" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "transportMode" TEXT NOT NULL DEFAULT 'COURIER',
  ADD COLUMN "courierName" TEXT,
  ADD COLUMN "trackingReference" TEXT,
  ADD COLUMN "authorisedSignatoryName" TEXT,
  ADD COLUMN "signatureMode" TEXT NOT NULL DEFAULT 'VISUAL_SPECIMEN_IMAGE',
  ADD COLUMN "customFieldsJson" TEXT,
  ADD COLUMN "pdfSha256Checksum" TEXT,
  ADD COLUMN "reprintCount" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "lastReprintedAt" TIMESTAMPTZ(3),
  ADD COLUMN "lastReprintedByUserId" TEXT;

CREATE UNIQUE INDEX "delivery_challans_verificationCode_key" ON "delivery_challans"("verificationCode");
CREATE INDEX "delivery_challans_purchaseId_idx" ON "delivery_challans"("purchaseId");
CREATE INDEX "delivery_challans_documentType_status_idx" ON "delivery_challans"("documentType", "status");

ALTER TABLE "delivery_challans"
  ADD CONSTRAINT "delivery_challans_purchaseId_fkey" FOREIGN KEY ("purchaseId") REFERENCES "purchases"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  ADD CONSTRAINT "delivery_challans_lastReprintedByUserId_fkey" FOREIGN KEY ("lastReprintedByUserId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "challan_items"
  ADD COLUMN "quantity" INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN "declaredValue" DECIMAL(14, 2);

ALTER TABLE "document_templates"
  ADD COLUMN "challanDocType" TEXT NOT NULL DEFAULT 'INTER_STATE_INWARD_COURIER',
  ADD COLUMN "numberingFormat" TEXT NOT NULL DEFAULT 'MQT-DC-{YYYY}{MM}{DD}-{SEQ}',
  ADD COLUMN "authorisedSignatoryName" TEXT,
  ADD COLUMN "authorisedSignatoryTitle" TEXT,
  ADD COLUMN "signatureMode" TEXT NOT NULL DEFAULT 'VISUAL_SPECIMEN_IMAGE',
  ADD COLUMN "complianceNotice" TEXT,
  ADD COLUMN "fieldConfigJson" TEXT,
  ADD COLUMN "letterheadFileId" TEXT,
  ADD COLUMN "signatureFileId" TEXT;

ALTER TABLE "document_templates"
  ADD CONSTRAINT "document_templates_letterheadFileId_fkey" FOREIGN KEY ("letterheadFileId") REFERENCES "file_metadata"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  ADD CONSTRAINT "document_templates_signatureFileId_fkey" FOREIGN KEY ("signatureFileId") REFERENCES "file_metadata"("id") ON DELETE SET NULL ON UPDATE CASCADE;
