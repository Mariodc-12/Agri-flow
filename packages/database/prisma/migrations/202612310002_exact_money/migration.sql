-- Money becomes exact NUMERIC(14,2). Existing values are rounded to whole kobo.
BEGIN;
ALTER TABLE "Product" ALTER COLUMN "price" TYPE NUMERIC(14,2) USING round("price"::numeric, 2);
ALTER TABLE "Transaction" ALTER COLUMN "totalAmount" TYPE NUMERIC(14,2) USING round("totalAmount"::numeric, 2),
  ALTER COLUMN "serviceFee" TYPE NUMERIC(14,2) USING round("serviceFee"::numeric, 2);
ALTER TABLE "Payment" ALTER COLUMN "amount" TYPE NUMERIC(14,2) USING round("amount"::numeric, 2);
ALTER TABLE "Equipment" ALTER COLUMN "rentalRate" TYPE NUMERIC(14,2) USING round("rentalRate"::numeric, 2);
ALTER TABLE "EquipmentBooking" ALTER COLUMN "totalAmount" TYPE NUMERIC(14,2) USING round("totalAmount"::numeric, 2),
  ALTER COLUMN "serviceFee" TYPE NUMERIC(14,2) USING round("serviceFee"::numeric, 2);
ALTER TABLE "BuyRequest" ALTER COLUMN "maxPrice" TYPE NUMERIC(14,2) USING round("maxPrice"::numeric, 2);
ALTER TABLE "BuyRequestReply" ALTER COLUMN "price" TYPE NUMERIC(14,2) USING round("price"::numeric, 2);
ALTER TABLE "PriceAlert" ALTER COLUMN "target" TYPE NUMERIC(14,2) USING round("target"::numeric, 2);
ALTER TABLE "MarketPrice" ALTER COLUMN "price" TYPE NUMERIC(14,2) USING round("price"::numeric, 2);
COMMIT;
