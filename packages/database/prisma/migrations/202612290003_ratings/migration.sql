-- Buyer ratings of sellers, one per completed deal
CREATE TABLE IF NOT EXISTS "Rating" (
  "id" TEXT NOT NULL,
  "transactionId" TEXT NOT NULL,
  "farmerId" TEXT NOT NULL,
  "buyerId" TEXT NOT NULL,
  "stars" INTEGER NOT NULL,
  "comment" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "Rating_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "Rating_stars_check" CHECK ("stars" BETWEEN 1 AND 5)
);
CREATE UNIQUE INDEX IF NOT EXISTS "Rating_transactionId_key" ON "Rating"("transactionId");
CREATE INDEX IF NOT EXISTS "Rating_farmerId_idx" ON "Rating"("farmerId");
