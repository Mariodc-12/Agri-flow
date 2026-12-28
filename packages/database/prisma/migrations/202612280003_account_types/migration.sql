ALTER TABLE "Farmer"
  ADD COLUMN "accountType" TEXT NOT NULL DEFAULT 'FARMER';

-- Preserve the capabilities that existing accounts already had: every
-- existing account could both publish listings and place offers.
UPDATE "Farmer" SET "accountType" = 'BOTH';

ALTER TABLE "Farmer"
  ADD CONSTRAINT "Farmer_accountType_check"
  CHECK ("accountType" IN ('BUYER', 'FARMER', 'BOTH'));
