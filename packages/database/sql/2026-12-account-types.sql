-- Adds buyer/farmer account types. Safe to run again: the backfill only happens when the column is first added.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = current_schema() AND table_name = 'Farmer' AND column_name = 'accountType'
  ) THEN
    ALTER TABLE "Farmer" ADD COLUMN "accountType" TEXT NOT NULL DEFAULT 'FARMER';
    -- Existing accounts could both sell and buy, so keep both abilities.
    UPDATE "Farmer" SET "accountType" = 'BOTH';
    ALTER TABLE "Farmer" ADD CONSTRAINT "Farmer_accountType_check"
      CHECK ("accountType" IN ('BUYER', 'FARMER', 'BOTH'));
  END IF;
END $$;
