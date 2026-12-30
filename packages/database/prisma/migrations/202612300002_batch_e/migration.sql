ALTER TABLE "Product" ADD COLUMN IF NOT EXISTS "lat" DOUBLE PRECISION;
ALTER TABLE "Product" ADD COLUMN IF NOT EXISTS "lng" DOUBLE PRECISION;

CREATE TABLE IF NOT EXISTS "PriceAlert" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "crop" TEXT NOT NULL,
  "direction" TEXT NOT NULL,
  "target" DOUBLE PRECISION NOT NULL,
  "active" BOOLEAN NOT NULL DEFAULT true,
  "lastTriggeredAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "PriceAlert_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "PriceAlert_crop_active_idx" ON "PriceAlert"("crop", "active");
CREATE INDEX IF NOT EXISTS "PriceAlert_userId_idx" ON "PriceAlert"("userId");

CREATE TABLE IF NOT EXISTS "BuyRequest" (
  "id" TEXT NOT NULL,
  "buyerId" TEXT NOT NULL,
  "crop" TEXT NOT NULL,
  "quantity" DOUBLE PRECISION NOT NULL,
  "unit" TEXT NOT NULL,
  "maxPrice" DOUBLE PRECISION,
  "location" TEXT NOT NULL,
  "note" TEXT,
  "status" TEXT NOT NULL DEFAULT 'OPEN',
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "BuyRequest_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "BuyRequest_status_createdAt_idx" ON "BuyRequest"("status", "createdAt");
CREATE INDEX IF NOT EXISTS "BuyRequest_buyerId_idx" ON "BuyRequest"("buyerId");

CREATE TABLE IF NOT EXISTS "BuyRequestReply" (
  "id" TEXT NOT NULL,
  "requestId" TEXT NOT NULL,
  "farmerId" TEXT NOT NULL,
  "price" DOUBLE PRECISION NOT NULL,
  "message" TEXT,
  "productId" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "BuyRequestReply_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "BuyRequestReply_requestId_fkey" FOREIGN KEY ("requestId") REFERENCES "BuyRequest"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "BuyRequestReply_requestId_farmerId_key" ON "BuyRequestReply"("requestId", "farmerId");
