-- Read-only. Every "bad" count should be 0 (the "legacy" row does not block the migration).
-- Run before the guardrail migration and from time to time after.
SELECT check_name, bad FROM (
  SELECT 'product amounts' AS check_name, count(*) AS bad FROM "Product" WHERE NOT ("price" > 0 AND "quantity" > 0)
  UNION ALL SELECT 'deal amounts', count(*) FROM "Transaction" WHERE NOT ("totalAmount" > 0 AND "serviceFee" >= 0 AND "serviceFee" <= "totalAmount")
  UNION ALL SELECT 'booking amounts or dates', count(*) FROM "EquipmentBooking" WHERE NOT ("units" > 0 AND "totalAmount" > 0 AND "serviceFee" >= 0 AND "endDate" >= "startDate")
  UNION ALL SELECT 'equipment rate', count(*) FROM "Equipment" WHERE NOT "rentalRate" > 0
  UNION ALL SELECT 'payment amount', count(*) FROM "Payment" WHERE NOT "amount" > 0
  UNION ALL SELECT 'two open deals on a product', count(*) FROM (SELECT 1 FROM "Transaction" WHERE "status" IN ('AWAITING_PAYMENT','LOCKED') GROUP BY "productId" HAVING count(*) > 1) x
  UNION ALL SELECT 'two pending offers by one buyer', count(*) FROM (SELECT 1 FROM "Transaction" WHERE "status" = 'PENDING' GROUP BY "productId", "buyerId" HAVING count(*) > 1) x
  UNION ALL SELECT 'two pending booking requests', count(*) FROM (SELECT 1 FROM "EquipmentBooking" WHERE "status" = 'REQUESTED' GROUP BY "equipmentId", "renterId" HAVING count(*) > 1) x
  UNION ALL SELECT 'ID number on two accounts', count(*) FROM (SELECT 1 FROM "Farmer" WHERE "kycStatus" IN ('PENDING','VERIFIED') AND "kycNinHash" IS NOT NULL GROUP BY "kycNinHash" HAVING count(*) > 1) x
  UNION ALL SELECT 'overlapping approved bookings', count(*) FROM "EquipmentBooking" a JOIN "EquipmentBooking" b ON a."equipmentId" = b."equipmentId" AND a."id" < b."id" AND a."status" = 'APPROVED' AND b."status" = 'APPROVED' AND a."startDate" <= b."endDate" AND b."startDate" <= a."endDate"
  UNION ALL SELECT 'orphaned ratings', count(*) FROM "Rating" r WHERE NOT EXISTS (SELECT 1 FROM "Transaction" WHERE "id" = r."transactionId") OR NOT EXISTS (SELECT 1 FROM "Farmer" WHERE "id" = r."farmerId") OR NOT EXISTS (SELECT 1 FROM "Buyer" WHERE "id" = r."buyerId")
  UNION ALL SELECT 'orphaned messages', count(*) FROM "DealMessage" m WHERE NOT EXISTS (SELECT 1 FROM "Transaction" WHERE "id" = m."transactionId") OR NOT EXISTS (SELECT 1 FROM "Farmer" WHERE "id" = m."senderId")
  UNION ALL SELECT 'orphaned bookings', count(*) FROM "EquipmentBooking" b WHERE NOT EXISTS (SELECT 1 FROM "Equipment" WHERE "id" = b."equipmentId") OR NOT EXISTS (SELECT 1 FROM "Farmer" WHERE "id" = b."renterId") OR NOT EXISTS (SELECT 1 FROM "Farmer" WHERE "id" = b."ownerId")
  UNION ALL SELECT 'orphaned requests and replies', (SELECT count(*) FROM "BuyRequest" r WHERE NOT EXISTS (SELECT 1 FROM "Farmer" WHERE "id" = r."buyerId")) + (SELECT count(*) FROM "BuyRequestReply" r WHERE NOT EXISTS (SELECT 1 FROM "Farmer" WHERE "id" = r."farmerId") OR (r."productId" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "Product" WHERE "id" = r."productId")))
  UNION ALL SELECT 'orphaned alerts, tokens, tickets', (SELECT count(*) FROM "PriceAlert" a WHERE NOT EXISTS (SELECT 1 FROM "Farmer" WHERE "id" = a."userId")) + (SELECT count(*) FROM "PasswordResetToken" t WHERE NOT EXISTS (SELECT 1 FROM "Farmer" WHERE "id" = t."farmerId")) + (SELECT count(*) FROM "SupportTicket" s WHERE s."userId" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "Farmer" WHERE "id" = s."userId"))
  UNION ALL SELECT 'legacy: money held but never paid', count(*) FROM "Transaction" WHERE "status" = 'LOCKED' AND "paymentStatus" = 'UNPAID'
) checks ORDER BY bad DESC, check_name;
