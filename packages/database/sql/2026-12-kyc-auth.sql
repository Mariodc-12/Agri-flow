-- Applied manually to Neon (database managed with `prisma db push`).
ALTER TABLE "Farmer"
  ADD COLUMN IF NOT EXISTS "email" TEXT,
  ADD COLUMN IF NOT EXISTS "username" TEXT,
  ADD COLUMN IF NOT EXISTS "passwordHash" TEXT,
  ADD COLUMN IF NOT EXISTS "kycStatus" TEXT NOT NULL DEFAULT 'UNVERIFIED',
  ADD COLUMN IF NOT EXISTS "kycIdType" TEXT,
  ADD COLUMN IF NOT EXISTS "kycNin" TEXT,
  ADD COLUMN IF NOT EXISTS "kycIdUrl" TEXT,
  ADD COLUMN IF NOT EXISTS "kycNote" TEXT,
  ADD COLUMN IF NOT EXISTS "kycSubmittedAt" TIMESTAMP,
  ADD COLUMN IF NOT EXISTS "verifiedAt" TIMESTAMP,
  ADD COLUMN IF NOT EXISTS "verifiedBy" TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS "Farmer_email_key" ON "Farmer"("email");
CREATE UNIQUE INDEX IF NOT EXISTS "Farmer_username_key" ON "Farmer"("username");
