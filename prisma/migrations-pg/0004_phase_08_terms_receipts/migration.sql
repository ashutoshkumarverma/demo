-- MAS Q TRADING PostgreSQL Parity Migration — Phase 08 (Terms Versioning, Agreement Acceptance & Immutable PDF Receipts)

CREATE TYPE "TermsVersionStatus" AS ENUM ('DRAFT', 'PUBLISHED', 'RETIRED');

ALTER TABLE "terms_versions"
  ADD COLUMN "status" "TermsVersionStatus" NOT NULL DEFAULT 'PUBLISHED',
  ADD COLUMN "requiresSellerSignature" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "createdByUserId" TEXT,
  ADD COLUMN "updatedByUserId" TEXT,
  ALTER COLUMN "publishedAt" DROP NOT NULL;

CREATE INDEX "terms_versions_isActive_status_idx" ON "terms_versions"("isActive", "status");

ALTER TABLE "terms_acceptances"
  ADD COLUMN "sellerReviewedCompleteText" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN "acceptanceMode" TEXT NOT NULL DEFAULT 'SELLER_ATTESTED_WITH_WITNESS',
  ADD COLUMN "employeeConfirmedByUserId" TEXT,
  ADD COLUMN "employeeConfirmedAt" TIMESTAMPTZ(3),
  ADD COLUMN "employeeConfirmationNote" TEXT,
  ADD COLUMN "signatureId" TEXT,
  ADD COLUMN "snapshotContent" TEXT;

CREATE UNIQUE INDEX "terms_acceptances_signatureId_key" ON "terms_acceptances"("signatureId");

ALTER TABLE "terms_acceptances"
  ADD CONSTRAINT "terms_acceptances_employeeConfirmedByUserId_fkey" FOREIGN KEY ("employeeConfirmedByUserId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  ADD CONSTRAINT "terms_acceptances_signatureId_fkey" FOREIGN KEY ("signatureId") REFERENCES "digital_signatures"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "purchase_receipts"
  ADD COLUMN "verificationCode" TEXT NOT NULL,
  ADD COLUMN "pdfSha256Checksum" TEXT NOT NULL,
  ADD COLUMN "issueType" TEXT NOT NULL DEFAULT 'ORIGINAL',
  ADD COLUMN "status" TEXT NOT NULL DEFAULT 'ISSUED',
  ADD COLUMN "reissueOfReceiptId" TEXT,
  ADD COLUMN "reprintCount" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "lastReprintedAt" TIMESTAMPTZ(3),
  ADD COLUMN "lastReprintedByUserId" TEXT,
  ADD COLUMN "voidReason" TEXT,
  ADD COLUMN "voidedAt" TIMESTAMPTZ(3);

CREATE UNIQUE INDEX "purchase_receipts_verificationCode_key" ON "purchase_receipts"("verificationCode");
CREATE INDEX "purchase_receipts_status_generatedAt_idx" ON "purchase_receipts"("status", "generatedAt");

ALTER TABLE "purchase_receipts"
  ADD CONSTRAINT "purchase_receipts_lastReprintedByUserId_fkey" FOREIGN KEY ("lastReprintedByUserId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  ADD CONSTRAINT "purchase_receipts_reissueOfReceiptId_fkey" FOREIGN KEY ("reissueOfReceiptId") REFERENCES "purchase_receipts"("id") ON DELETE SET NULL ON UPDATE CASCADE;
