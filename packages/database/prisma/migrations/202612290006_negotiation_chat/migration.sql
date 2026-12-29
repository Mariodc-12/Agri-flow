ALTER TABLE "Transaction" ADD COLUMN "offerBy" TEXT NOT NULL DEFAULT 'BUYER';

CREATE TABLE "DealMessage" (
  "id" TEXT NOT NULL,
  "transactionId" TEXT NOT NULL,
  "senderId" TEXT NOT NULL,
  "body" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "DealMessage_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "DealMessage_transactionId_createdAt_idx" ON "DealMessage"("transactionId", "createdAt");
