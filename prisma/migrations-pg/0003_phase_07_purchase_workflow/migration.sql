-- Phase 07: Purchase Management and Transaction Workflow (PostgreSQL DDL)
ALTER TYPE "PurchaseStatus" ADD VALUE IF NOT EXISTS 'PENDING_VERIFICATION';
ALTER TYPE "PurchaseStatus" ADD VALUE IF NOT EXISTS 'CANCELLED';

ALTER TABLE "purchases"
  ADD COLUMN IF NOT EXISTS "idempotencyKey" TEXT,
  ADD COLUMN IF NOT EXISTS "correctionOfPurchaseId" TEXT,
  ADD COLUMN IF NOT EXISTS "adjustmentAmount" DECIMAL(14,2) NOT NULL DEFAULT 0.00,
  ADD COLUMN IF NOT EXISTS "adjustmentReason" TEXT,
  ADD COLUMN IF NOT EXISTS "declarationConfirmed" BOOLEAN NOT NULL DEFAULT false;

CREATE UNIQUE INDEX IF NOT EXISTS "purchases_idempotencyKey_key" ON "purchases"("idempotencyKey");
CREATE INDEX IF NOT EXISTS "purchases_correctionOfPurchaseId_idx" ON "purchases"("correctionOfPurchaseId");

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'purchases_correctionOfPurchaseId_fkey'
  ) THEN
    ALTER TABLE "purchases"
      ADD CONSTRAINT "purchases_correctionOfPurchaseId_fkey"
      FOREIGN KEY ("correctionOfPurchaseId") REFERENCES "purchases"("id")
      ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;
