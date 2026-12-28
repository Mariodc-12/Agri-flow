-- Encrypted ID numbers (ciphertext in kycNin; last four + keyed hash in separate columns)
ALTER TABLE "Farmer" ADD COLUMN IF NOT EXISTS "kycNinLast4" TEXT;
ALTER TABLE "Farmer" ADD COLUMN IF NOT EXISTS "kycNinHash" TEXT;
CREATE INDEX IF NOT EXISTS "Farmer_kycNinHash_idx" ON "Farmer"("kycNinHash");

-- Payment deadline for accepted offers
ALTER TABLE "Transaction" ADD COLUMN IF NOT EXISTS "paymentDueAt" TIMESTAMP(3);
-- Give already-accepted unpaid deals a fresh 24h window from the release
UPDATE "Transaction" SET "paymentDueAt" = now() + interval '24 hours'
 WHERE "status" = 'AWAITING_PAYMENT' AND "paymentStatus" = 'UNPAID' AND "paymentDueAt" IS NULL;
