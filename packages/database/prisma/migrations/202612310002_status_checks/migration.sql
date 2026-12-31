-- Lock status columns to the values the application actually uses.
-- Only columns whose full value list is confirmed from code and live data.
ALTER TABLE "Product" ADD CONSTRAINT "Product_status_valid"
  CHECK ("status" IN ('AVAILABLE','RESERVED_AWAITING_PAYMENT','PENDING_DELIVERY','SOLD','REMOVED'));
ALTER TABLE "Transaction" ADD CONSTRAINT "Transaction_settlementStatus_valid"
  CHECK ("settlementStatus" IN ('NONE','PAYOUT_PENDING','PAYOUT_PROCESSING','PAID_OUT','PAYOUT_FAILED','REFUND_PENDING','REFUND_PROCESSING','REFUNDED'));
ALTER TABLE "Transaction" ADD CONSTRAINT "Transaction_disputeStatus_valid"
  CHECK ("disputeStatus" IN ('NONE','OPEN','RESOLVED_RELEASE','RESOLVED_REFUND'));
ALTER TABLE "Farmer" ADD CONSTRAINT "Farmer_kycStatus_valid"
  CHECK ("kycStatus" IN ('UNVERIFIED','PENDING','VERIFIED','REJECTED'));
