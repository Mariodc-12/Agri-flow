ALTER TABLE "Transaction"
  ADD COLUMN "paymentStatus" TEXT NOT NULL DEFAULT 'UNPAID',
  ADD COLUMN "paymentReference" TEXT,
  ADD COLUMN "paymentPaidAt" TIMESTAMP(3);

CREATE UNIQUE INDEX "Transaction_paymentReference_key" ON "Transaction"("paymentReference");

ALTER TABLE "Farmer"
  ADD COLUMN "isSuspended" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "suspendedAt" TIMESTAMP(3),
  ADD COLUMN "suspensionReason" TEXT;

CREATE TABLE "AdminAuditLog" (
  "id" TEXT NOT NULL,
  "adminId" TEXT NOT NULL,
  "action" TEXT NOT NULL,
  "entity" TEXT NOT NULL,
  "entityId" TEXT NOT NULL,
  "metadata" JSONB,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "AdminAuditLog_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "AdminAuditLog_entity_entityId_createdAt_idx"
  ON "AdminAuditLog"("entity", "entityId", "createdAt");
CREATE INDEX "AdminAuditLog_adminId_createdAt_idx"
  ON "AdminAuditLog"("adminId", "createdAt");

CREATE TABLE "PasswordResetToken" (
  "id" TEXT NOT NULL,
  "farmerId" TEXT NOT NULL,
  "tokenHash" TEXT NOT NULL,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "usedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "PasswordResetToken_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "PasswordResetToken_tokenHash_key" ON "PasswordResetToken"("tokenHash");
CREATE INDEX "PasswordResetToken_farmerId_expiresAt_idx"
  ON "PasswordResetToken"("farmerId", "expiresAt");
