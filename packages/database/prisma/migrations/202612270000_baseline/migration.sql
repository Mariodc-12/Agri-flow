-- Baseline: the schema as it stood before the first tracked migration, including the
-- account/KYC columns that were previously applied by hand (see sql/2026-12-kyc-auth.sql).
-- Production already contains all of this. Do NOT run it there; mark it applied instead:
--   npx prisma migrate resolve --applied 202612270000_baseline   (and each later migration)

CREATE TABLE "Buyer" (
  "id" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "phone" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "Buyer_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "Buyer_phone_key" ON "Buyer"("phone");

CREATE TABLE "Farmer" (
  "id" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "phone" TEXT NOT NULL,
  "location" TEXT NOT NULL,
  "isAdmin" BOOLEAN NOT NULL DEFAULT false,
  "email" TEXT,
  "username" TEXT,
  "passwordHash" TEXT,
  "kycStatus" TEXT NOT NULL DEFAULT 'UNVERIFIED',
  "kycIdType" TEXT,
  "kycNin" TEXT,
  "kycIdUrl" TEXT,
  "kycNote" TEXT,
  "kycSubmittedAt" TIMESTAMP(3),
  "verifiedAt" TIMESTAMP(3),
  "verifiedBy" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "Farmer_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "Farmer_phone_key" ON "Farmer"("phone");
CREATE UNIQUE INDEX "Farmer_email_key" ON "Farmer"("email");
CREATE UNIQUE INDEX "Farmer_username_key" ON "Farmer"("username");

CREATE TABLE "Product" (
  "id" TEXT NOT NULL,
  "crop" TEXT NOT NULL,
  "quantity" DOUBLE PRECISION NOT NULL,
  "unit" TEXT NOT NULL,
  "price" DOUBLE PRECISION NOT NULL,
  "description" TEXT,
  "location" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'AVAILABLE',
  "images" TEXT[] DEFAULT ARRAY[]::TEXT[],
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "farmerId" TEXT NOT NULL,
  CONSTRAINT "Product_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "Transaction" (
  "id" TEXT NOT NULL,
  "totalAmount" DOUBLE PRECISION NOT NULL,
  "serviceFee" DOUBLE PRECISION NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'LOCKED',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "productId" TEXT NOT NULL,
  "farmerId" TEXT NOT NULL,
  "buyerId" TEXT NOT NULL,
  CONSTRAINT "Transaction_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "MarketPrice" (
  "id" TEXT NOT NULL,
  "crop" TEXT NOT NULL,
  "location" TEXT NOT NULL,
  "price" DOUBLE PRECISION NOT NULL,
  "unit" TEXT NOT NULL,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "MarketPrice_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "MarketPrice_crop_location_key" ON "MarketPrice"("crop", "location");

CREATE TABLE "Notification" (
  "id" TEXT NOT NULL,
  "farmerId" TEXT NOT NULL,
  "message" TEXT NOT NULL,
  "type" TEXT NOT NULL,
  "read" BOOLEAN NOT NULL DEFAULT false,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "Notification_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "Product" ADD CONSTRAINT "Product_farmerId_fkey" FOREIGN KEY ("farmerId") REFERENCES "Farmer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Transaction" ADD CONSTRAINT "Transaction_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Transaction" ADD CONSTRAINT "Transaction_farmerId_fkey" FOREIGN KEY ("farmerId") REFERENCES "Farmer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Transaction" ADD CONSTRAINT "Transaction_buyerId_fkey" FOREIGN KEY ("buyerId") REFERENCES "Buyer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_farmerId_fkey" FOREIGN KEY ("farmerId") REFERENCES "Farmer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
