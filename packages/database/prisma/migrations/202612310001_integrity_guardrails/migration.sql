-- Database guardrails from the integrity audit. All or nothing: if existing data breaks a rule,
-- nothing changes. Run packages/database/checks/integrity.sql first; every count must be 0.
BEGIN;

-- Image lists are never NULL.
UPDATE "Product" SET "images" = '{}' WHERE "images" IS NULL;
UPDATE "Transaction" SET "disputeImages" = '{}' WHERE "disputeImages" IS NULL;
ALTER TABLE "Product" ALTER COLUMN "images" SET NOT NULL;
ALTER TABLE "Transaction" ALTER COLUMN "disputeImages" SET NOT NULL;

-- Amounts.
ALTER TABLE "Product" ADD CONSTRAINT "Product_amounts_check" CHECK ("price" > 0 AND "quantity" > 0);
ALTER TABLE "Transaction" ADD CONSTRAINT "Transaction_amounts_check" CHECK ("totalAmount" > 0 AND "serviceFee" >= 0 AND "serviceFee" <= "totalAmount");
ALTER TABLE "EquipmentBooking" ADD CONSTRAINT "EquipmentBooking_amounts_check" CHECK ("units" > 0 AND "totalAmount" > 0 AND "serviceFee" >= 0 AND "endDate" >= "startDate");
ALTER TABLE "Equipment" ADD CONSTRAINT "Equipment_rate_check" CHECK ("rentalRate" > 0);
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_amount_check" CHECK ("amount" > 0);

-- Status values.
ALTER TABLE "Product" ADD CONSTRAINT "Product_status_check" CHECK ("status" IN ('AVAILABLE','RESERVED_AWAITING_PAYMENT','PENDING_DELIVERY','SOLD','REMOVED'));
ALTER TABLE "Transaction" ADD CONSTRAINT "Transaction_status_check" CHECK (
  "status" IN ('PENDING','AWAITING_PAYMENT','LOCKED','COMPLETED','REJECTED','CANCELLED','EXPIRED','REFUNDED')
  AND "paymentStatus" IN ('UNPAID','PENDING_CONFIRMATION','PAID')
  AND "settlementStatus" IN ('NONE','PAYOUT_PENDING','PAYOUT_PROCESSING','PAYOUT_FAILED','PAID_OUT','REFUND_PENDING','REFUND_PROCESSING','REFUNDED')
  AND "disputeStatus" IN ('NONE','OPEN','RESOLVED_RELEASE','RESOLVED_REFUND'));
ALTER TABLE "EquipmentBooking" ADD CONSTRAINT "EquipmentBooking_status_check" CHECK (
  "status" IN ('REQUESTED','APPROVED','DECLINED','CANCELLED','COMPLETED')
  AND "paymentStatus" IN ('NONE','UNPAID','PENDING_CONFIRMATION','PAID')
  AND "settlementStatus" IN ('NONE','PAYOUT_PENDING','PAYOUT_PROCESSING','PAYOUT_FAILED','PAID_OUT','REFUND_PENDING','REFUND_PROCESSING','REFUNDED')
  AND "disputeStatus" IN ('NONE','OPEN','RESOLVED_RELEASE','RESOLVED_REFUND'));
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_status_check" CHECK ("status" IN ('INITIATED','SUCCESS','FAILED','PENDING_REVIEW','REJECTED','NEEDS_REFUND','AMOUNT_MISMATCH','REFUNDED'));
ALTER TABLE "Farmer" ADD CONSTRAINT "Farmer_kycStatus_check" CHECK ("kycStatus" IN ('UNVERIFIED','PENDING','VERIFIED','REJECTED'));
ALTER TABLE "Equipment" ADD CONSTRAINT "Equipment_availability_check" CHECK ("availability" IN ('AVAILABLE','UNAVAILABLE'));
ALTER TABLE "BuyRequest" ADD CONSTRAINT "BuyRequest_status_check" CHECK ("status" IN ('OPEN','CLOSED'));
ALTER TABLE "SupportTicket" ADD CONSTRAINT "SupportTicket_status_check" CHECK ("status" IN ('OPEN','RESOLVED'));
ALTER TABLE "PriceAlert" ADD CONSTRAINT "PriceAlert_direction_check" CHECK ("direction" IN ('BELOW','ABOVE'));

-- Relationships. Payment (shared id column) and AdminAuditLog (history) are deliberately left out.
ALTER TABLE "Rating" ADD CONSTRAINT "Rating_transactionId_fkey" FOREIGN KEY ("transactionId") REFERENCES "Transaction"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Rating" ADD CONSTRAINT "Rating_farmerId_fkey" FOREIGN KEY ("farmerId") REFERENCES "Farmer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Rating" ADD CONSTRAINT "Rating_buyerId_fkey" FOREIGN KEY ("buyerId") REFERENCES "Buyer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "DealMessage" ADD CONSTRAINT "DealMessage_transactionId_fkey" FOREIGN KEY ("transactionId") REFERENCES "Transaction"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "DealMessage" ADD CONSTRAINT "DealMessage_senderId_fkey" FOREIGN KEY ("senderId") REFERENCES "Farmer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "EquipmentBooking" ADD CONSTRAINT "EquipmentBooking_equipmentId_fkey" FOREIGN KEY ("equipmentId") REFERENCES "Equipment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "EquipmentBooking" ADD CONSTRAINT "EquipmentBooking_renterId_fkey" FOREIGN KEY ("renterId") REFERENCES "Farmer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "EquipmentBooking" ADD CONSTRAINT "EquipmentBooking_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "Farmer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "BuyRequest" ADD CONSTRAINT "BuyRequest_buyerId_fkey" FOREIGN KEY ("buyerId") REFERENCES "Farmer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "BuyRequestReply" ADD CONSTRAINT "BuyRequestReply_farmerId_fkey" FOREIGN KEY ("farmerId") REFERENCES "Farmer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "BuyRequestReply" ADD CONSTRAINT "BuyRequestReply_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "PriceAlert" ADD CONSTRAINT "PriceAlert_userId_fkey" FOREIGN KEY ("userId") REFERENCES "Farmer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "PasswordResetToken" ADD CONSTRAINT "PasswordResetToken_farmerId_fkey" FOREIGN KEY ("farmerId") REFERENCES "Farmer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "SupportTicket" ADD CONSTRAINT "SupportTicket_userId_fkey" FOREIGN KEY ("userId") REFERENCES "Farmer"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Query indexes (the tables are small, so these lock for milliseconds).
CREATE INDEX IF NOT EXISTS "Product_status_createdAt_idx" ON "Product"("status", "createdAt");
CREATE INDEX IF NOT EXISTS "Product_farmerId_idx" ON "Product"("farmerId");
CREATE INDEX IF NOT EXISTS "Transaction_farmerId_idx" ON "Transaction"("farmerId");
CREATE INDEX IF NOT EXISTS "Transaction_buyerId_idx" ON "Transaction"("buyerId");
CREATE INDEX IF NOT EXISTS "Transaction_productId_status_idx" ON "Transaction"("productId", "status");
CREATE INDEX IF NOT EXISTS "Transaction_status_paymentDueAt_idx" ON "Transaction"("status", "paymentDueAt");
CREATE INDEX IF NOT EXISTS "Transaction_settlementStatus_idx" ON "Transaction"("settlementStatus");
CREATE INDEX IF NOT EXISTS "Notification_farmerId_createdAt_idx" ON "Notification"("farmerId", "createdAt");

-- "Only one" rules.
CREATE UNIQUE INDEX "Transaction_one_open_per_product" ON "Transaction"("productId") WHERE "status" IN ('AWAITING_PAYMENT','LOCKED');
CREATE UNIQUE INDEX "Transaction_one_pending_offer" ON "Transaction"("productId", "buyerId") WHERE "status" = 'PENDING';
CREATE UNIQUE INDEX "EquipmentBooking_one_pending_request" ON "EquipmentBooking"("equipmentId", "renterId") WHERE "status" = 'REQUESTED';
CREATE UNIQUE INDEX "Farmer_one_account_per_id" ON "Farmer"("kycNinHash") WHERE "kycStatus" IN ('PENDING','VERIFIED');

-- A machine cannot be confirmed twice for overlapping dates.
CREATE EXTENSION IF NOT EXISTS btree_gist;
ALTER TABLE "EquipmentBooking" ADD CONSTRAINT "EquipmentBooking_no_overlap"
  EXCLUDE USING gist ("equipmentId" WITH =, tsrange("startDate", "endDate", '[]') WITH &&) WHERE ("status" = 'APPROVED');

-- Status history, written by the database itself: "when did this deal complete?"
CREATE TABLE "StatusHistory" (
  "id" SERIAL NOT NULL,
  "entity" TEXT NOT NULL,
  "entityId" TEXT NOT NULL,
  "fromStatus" TEXT,
  "toStatus" TEXT NOT NULL,
  "changedAt" TIMESTAMP(3) NOT NULL DEFAULT (now() AT TIME ZONE 'utc'),
  CONSTRAINT "StatusHistory_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "StatusHistory_entity_entityId_idx" ON "StatusHistory"("entity", "entityId");

CREATE FUNCTION record_status_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO "StatusHistory" ("entity", "entityId", "toStatus") VALUES (TG_TABLE_NAME, NEW."id", NEW."status");
  ELSIF NEW."status" IS DISTINCT FROM OLD."status" THEN
    INSERT INTO "StatusHistory" ("entity", "entityId", "fromStatus", "toStatus") VALUES (TG_TABLE_NAME, NEW."id", OLD."status", NEW."status");
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER "Product_status_history" AFTER INSERT OR UPDATE OF "status" ON "Product" FOR EACH ROW EXECUTE FUNCTION record_status_change();
CREATE TRIGGER "Transaction_status_history" AFTER INSERT OR UPDATE OF "status" ON "Transaction" FOR EACH ROW EXECUTE FUNCTION record_status_change();
CREATE TRIGGER "EquipmentBooking_status_history" AFTER INSERT OR UPDATE OF "status" ON "EquipmentBooking" FOR EACH ROW EXECUTE FUNCTION record_status_change();

COMMIT;
