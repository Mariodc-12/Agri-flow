-- Money columns may hold at most 2 decimal places (kobo). The application already rounds
-- with roundMoney(); this makes the database refuse anything else.
ALTER TABLE "Product" ADD CONSTRAINT "Product_price_2dp" CHECK (round("price"::numeric, 2) = "price"::numeric);
ALTER TABLE "Transaction" ADD CONSTRAINT "Transaction_money_2dp"
  CHECK (round("totalAmount"::numeric, 2) = "totalAmount"::numeric AND round("serviceFee"::numeric, 2) = "serviceFee"::numeric);
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_amount_2dp" CHECK (round("amount"::numeric, 2) = "amount"::numeric);
ALTER TABLE "Equipment" ADD CONSTRAINT "Equipment_rate_2dp" CHECK (round("rentalRate"::numeric, 2) = "rentalRate"::numeric);
ALTER TABLE "EquipmentBooking" ADD CONSTRAINT "EquipmentBooking_money_2dp"
  CHECK (round("totalAmount"::numeric, 2) = "totalAmount"::numeric AND round("serviceFee"::numeric, 2) = "serviceFee"::numeric);
ALTER TABLE "BuyRequestReply" ADD CONSTRAINT "BuyRequestReply_price_2dp" CHECK (round("price"::numeric, 2) = "price"::numeric);
