ALTER TABLE "Transaction"
  ADD COLUMN "paymentMethod" TEXT,
  ADD COLUMN "settlementStatus" TEXT NOT NULL DEFAULT 'NONE',
  ADD COLUMN "settlementReference" TEXT,
  ADD COLUMN "settledAt" TIMESTAMP(3),
  ADD COLUMN "disputeStatus" TEXT NOT NULL DEFAULT 'NONE',
  ADD COLUMN "disputeReason" TEXT,
  ADD COLUMN "disputeOpenedAt" TIMESTAMP(3),
  ADD COLUMN "disputeResolvedAt" TIMESTAMP(3),
  ADD COLUMN "disputeNote" TEXT;

ALTER TABLE "Farmer"
  ADD COLUMN "bankName" TEXT,
  ADD COLUMN "bankAccountNumber" TEXT,
  ADD COLUMN "bankAccountName" TEXT;

CREATE TABLE "Payment" (
  "id" TEXT NOT NULL,
  "transactionId" TEXT NOT NULL,
  "method" TEXT NOT NULL,
  "reference" TEXT NOT NULL,
  "amount" DOUBLE PRECISION NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'INITIATED',
  "senderName" TEXT,
  "providerRef" TEXT,
  "confirmedBy" TEXT,
  "confirmedAt" TIMESTAMP(3),
  "note" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "Payment_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "Payment_reference_key" ON "Payment"("reference");
CREATE INDEX "Payment_transactionId_idx" ON "Payment"("transactionId");
CREATE INDEX "Payment_status_method_idx" ON "Payment"("status", "method");
