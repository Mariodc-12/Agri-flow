-- Integrity tests: each block must be REJECTED by the database. Run in CI after all
-- migrations: psql -v ON_ERROR_STOP=1 -f constraints.sql   (rolls back, leaves no data)
BEGIN;
INSERT INTO "Farmer"(id,name,phone,location) VALUES ('f1','A','0801','Kano'),('f2','B','0802','Kano');
INSERT INTO "Buyer"(id,name,phone) VALUES ('f2','B','0802');
INSERT INTO "Product"(id,crop,quantity,unit,price,location,"farmerId") VALUES ('p1','Maize',10,'kg',100,'Kano','f1');
INSERT INTO "Equipment"(id,name,type,"rentalRate","rateUnit",location,"ownerId") VALUES ('e1','Tractor','TRACTOR',500,'DAY','Kano','f1');

CREATE OR REPLACE FUNCTION pg_temp.must_fail(label text, stmt text) RETURNS void AS $$
BEGIN
  BEGIN
    EXECUTE stmt;
  EXCEPTION WHEN OTHERS THEN
    RAISE NOTICE 'PASS (rejected): %', label; RETURN;
  END;
  RAISE EXCEPTION 'FAIL (was accepted): %', label;
END $$ LANGUAGE plpgsql;

SELECT pg_temp.must_fail('negative price', $$INSERT INTO "Product"(id,crop,quantity,unit,price,location,"farmerId") VALUES ('x1','M',1,'kg',-5,'K','f1')$$);
SELECT pg_temp.must_fail('zero quantity', $$INSERT INTO "Product"(id,crop,quantity,unit,price,location,"farmerId") VALUES ('x2','M',0,'kg',5,'K','f1')$$);
SELECT pg_temp.must_fail('price with 3 decimals', $$INSERT INTO "Product"(id,crop,quantity,unit,price,location,"farmerId") VALUES ('x3','M',1,'kg',10.555,'K','f1')$$);
SELECT pg_temp.must_fail('product with unknown status', $$UPDATE "Product" SET status='BANANA' WHERE id='p1'$$);
SELECT pg_temp.must_fail('product for missing farmer', $$INSERT INTO "Product"(id,crop,quantity,unit,price,location,"farmerId") VALUES ('x4','M',1,'kg',5,'K','nobody')$$);
SELECT pg_temp.must_fail('unknown KYC status', $$UPDATE "Farmer" SET "kycStatus"='MAYBE' WHERE id='f1'$$);

INSERT INTO "Transaction"(id,"totalAmount","serviceFee","productId","farmerId","buyerId",status) VALUES ('t1',100,3,'p1','f1','f2','AWAITING_PAYMENT');
SELECT pg_temp.must_fail('second open deal on same product', $$INSERT INTO "Transaction"(id,"totalAmount","serviceFee","productId","farmerId","buyerId",status) VALUES ('t2',100,3,'p1','f1','f2','LOCKED')$$);
SELECT pg_temp.must_fail('unknown settlement status', $$UPDATE "Transaction" SET "settlementStatus"='MAGIC' WHERE id='t1'$$);
SELECT pg_temp.must_fail('unknown dispute status', $$UPDATE "Transaction" SET "disputeStatus"='MAGIC' WHERE id='t1'$$);
SELECT pg_temp.must_fail('zero deal amount', $$UPDATE "Transaction" SET "totalAmount"=0 WHERE id='t1'$$);
SELECT pg_temp.must_fail('deal amount with 3 decimals', $$UPDATE "Transaction" SET "totalAmount"=99.999 WHERE id='t1'$$);
SELECT pg_temp.must_fail('rating for missing deal', $$INSERT INTO "Rating"(id,"transactionId","farmerId","buyerId",stars) VALUES ('r1','nope','f1','f2',5)$$);

INSERT INTO "EquipmentBooking"(id,"equipmentId","renterId","ownerId","startDate","endDate",units,"totalAmount",status) VALUES ('b1','e1','f2','f1','2027-01-10','2027-01-12 23:59:59',1,1500,'APPROVED');
SELECT pg_temp.must_fail('overlapping approved booking', $$INSERT INTO "EquipmentBooking"(id,"equipmentId","renterId","ownerId","startDate","endDate",units,"totalAmount",status) VALUES ('b2','e1','f2','f1','2027-01-12','2027-01-13',1,1000,'APPROVED')$$);
SELECT pg_temp.must_fail('booking ends before it starts', $$INSERT INTO "EquipmentBooking"(id,"equipmentId","renterId","ownerId","startDate","endDate",units,"totalAmount") VALUES ('b3','e1','f2','f1','2027-02-05','2027-02-01',1,1000)$$);
SELECT pg_temp.must_fail('booking for missing equipment', $$INSERT INTO "EquipmentBooking"(id,"equipmentId","renterId","ownerId","startDate","endDate",units,"totalAmount") VALUES ('b4','nope','f2','f1','2027-02-01','2027-02-02',1,1000)$$);
-- A PENDING (not approved) overlapping booking must still be allowed.
INSERT INTO "EquipmentBooking"(id,"equipmentId","renterId","ownerId","startDate","endDate",units,"totalAmount",status) VALUES ('b5','e1','f2','f1','2027-01-11','2027-01-11 23:59:59',1,500,'REQUESTED');
ROLLBACK;
