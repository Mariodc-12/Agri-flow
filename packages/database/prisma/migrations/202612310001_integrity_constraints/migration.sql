-- Integrity constraints from docs/DATABASE_AUDIT.md (additive; each can be undone by dropping it).
-- Every check below was counted on the live database first: 0 violating rows.

-- 1. Array columns the schema declares required but were created nullable.
UPDATE "Product" SET "images" = '{}' WHERE "images" IS NULL;
ALTER TABLE "Product" ALTER COLUMN "images" SET DEFAULT '{}', ALTER COLUMN "images" SET NOT NULL;
UPDATE "Transaction" SET "disputeImages" = '{}' WHERE "disputeImages" IS NULL;
ALTER TABLE "Transaction" ALTER COLUMN "disputeImages" SET DEFAULT '{}', ALTER COLUMN "disputeImages" SET NOT NULL;

-- 2. Amounts and quantities must make sense.
ALTER TABLE "Product" ADD CONSTRAINT "Product_price_positive" CHECK ("price" > 0), ADD CONSTRAINT "Product_quantity_positive" CHECK ("quantity" > 0);
ALTER TABLE "Transaction" ADD CONSTRAINT "Transaction_amount_positive" CHECK ("totalAmount" > 0), ADD CONSTRAINT "Transaction_fee_not_negative" CHECK ("serviceFee" >= 0);
ALTER TABLE "Equipment" ADD CONSTRAINT "Equipment_rate_positive" CHECK ("rentalRate" > 0);
ALTER TABLE "EquipmentBooking" ADD CONSTRAINT "EquipmentBooking_units_positive" CHECK ("units" > 0), ADD CONSTRAINT "EquipmentBooking_amount_positive" CHECK ("totalAmount" > 0), ADD CONSTRAINT "EquipmentBooking_dates_ordered" CHECK ("endDate" >= "startDate");
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_amount_positive" CHECK ("amount" > 0);
ALTER TABLE "BuyRequest" ADD CONSTRAINT "BuyRequest_quantity_positive" CHECK ("quantity" > 0);
ALTER TABLE "BuyRequestReply" ADD CONSTRAINT "BuyRequestReply_price_positive" CHECK ("price" > 0);
ALTER TABLE "PriceAlert" ADD CONSTRAINT "PriceAlert_target_positive" CHECK ("target" > 0);

-- 3. Missing foreign keys. History (ratings, chat, rentals) is protected (RESTRICT);
--    personal convenience data goes away with the account (CASCADE) or detaches (SET NULL).
ALTER TABLE "Rating" ADD CONSTRAINT "Rating_transactionId_fkey" FOREIGN KEY ("transactionId") REFERENCES "Transaction"("id") ON UPDATE CASCADE ON DELETE RESTRICT;
ALTER TABLE "Rating" ADD CONSTRAINT "Rating_farmerId_fkey" FOREIGN KEY ("farmerId") REFERENCES "Farmer"("id") ON UPDATE CASCADE ON DELETE RESTRICT;
ALTER TABLE "Rating" ADD CONSTRAINT "Rating_buyerId_fkey" FOREIGN KEY ("buyerId") REFERENCES "Buyer"("id") ON UPDATE CASCADE ON DELETE RESTRICT;
ALTER TABLE "DealMessage" ADD CONSTRAINT "DealMessage_transactionId_fkey" FOREIGN KEY ("transactionId") REFERENCES "Transaction"("id") ON UPDATE CASCADE ON DELETE RESTRICT;
ALTER TABLE "DealMessage" ADD CONSTRAINT "DealMessage_senderId_fkey" FOREIGN KEY ("senderId") REFERENCES "Farmer"("id") ON UPDATE CASCADE ON DELETE RESTRICT;
ALTER TABLE "EquipmentBooking" ADD CONSTRAINT "EquipmentBooking_equipmentId_fkey" FOREIGN KEY ("equipmentId") REFERENCES "Equipment"("id") ON UPDATE CASCADE ON DELETE RESTRICT;
ALTER TABLE "EquipmentBooking" ADD CONSTRAINT "EquipmentBooking_renterId_fkey" FOREIGN KEY ("renterId") REFERENCES "Farmer"("id") ON UPDATE CASCADE ON DELETE RESTRICT;
ALTER TABLE "EquipmentBooking" ADD CONSTRAINT "EquipmentBooking_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "Farmer"("id") ON UPDATE CASCADE ON DELETE RESTRICT;
ALTER TABLE "BuyRequest" ADD CONSTRAINT "BuyRequest_buyerId_fkey" FOREIGN KEY ("buyerId") REFERENCES "Farmer"("id") ON UPDATE CASCADE ON DELETE CASCADE;
ALTER TABLE "BuyRequestReply" ADD CONSTRAINT "BuyRequestReply_farmerId_fkey" FOREIGN KEY ("farmerId") REFERENCES "Farmer"("id") ON UPDATE CASCADE ON DELETE CASCADE;
ALTER TABLE "BuyRequestReply" ADD CONSTRAINT "BuyRequestReply_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON UPDATE CASCADE ON DELETE SET NULL;
ALTER TABLE "PriceAlert" ADD CONSTRAINT "PriceAlert_userId_fkey" FOREIGN KEY ("userId") REFERENCES "Farmer"("id") ON UPDATE CASCADE ON DELETE CASCADE;
ALTER TABLE "PasswordResetToken" ADD CONSTRAINT "PasswordResetToken_farmerId_fkey" FOREIGN KEY ("farmerId") REFERENCES "Farmer"("id") ON UPDATE CASCADE ON DELETE CASCADE;
ALTER TABLE "SupportTicket" ADD CONSTRAINT "SupportTicket_userId_fkey" FOREIGN KEY ("userId") REFERENCES "Farmer"("id") ON UPDATE CASCADE ON DELETE SET NULL;

-- 4. Indexes for the hot lookups.
CREATE INDEX "Product_status_createdAt_idx" ON "Product"("status", "createdAt");
CREATE INDEX "Product_farmerId_idx" ON "Product"("farmerId");
CREATE INDEX "Transaction_farmerId_idx" ON "Transaction"("farmerId");
CREATE INDEX "Transaction_buyerId_idx" ON "Transaction"("buyerId");
CREATE INDEX "Transaction_productId_status_idx" ON "Transaction"("productId", "status");
CREATE INDEX "Transaction_status_paymentDueAt_idx" ON "Transaction"("status", "paymentDueAt");
CREATE INDEX "Transaction_settlementStatus_idx" ON "Transaction"("settlementStatus");
CREATE INDEX "Notification_farmerId_createdAt_idx" ON "Notification"("farmerId", "createdAt");

-- 5. A product can have only one live deal; one national ID can back only one live account.
CREATE UNIQUE INDEX "Transaction_one_open_deal_per_product" ON "Transaction"("productId") WHERE "status" IN ('AWAITING_PAYMENT', 'LOCKED');
CREATE UNIQUE INDEX "Farmer_kycNinHash_live_key" ON "Farmer"("kycNinHash") WHERE "kycNinHash" IS NOT NULL AND "kycStatus" IN ('PENDING', 'VERIFIED');

-- 6. Equipment cannot be double-booked.
CREATE EXTENSION IF NOT EXISTS btree_gist;
ALTER TABLE "EquipmentBooking" ADD CONSTRAINT "EquipmentBooking_no_double_booking"
  EXCLUDE USING gist ("equipmentId" WITH =, tsrange("startDate", "endDate", '[]') WITH &&) WHERE ("status" = 'APPROVED');
