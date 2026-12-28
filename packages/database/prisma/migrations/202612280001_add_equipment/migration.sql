CREATE TABLE "Equipment" (
  "id" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "type" TEXT NOT NULL,
  "description" TEXT,
  "rentalRate" DOUBLE PRECISION NOT NULL,
  "rateUnit" TEXT NOT NULL,
  "location" TEXT NOT NULL,
  "availability" TEXT NOT NULL DEFAULT 'AVAILABLE',
  "images" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "ownerId" TEXT NOT NULL,
  CONSTRAINT "Equipment_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "Equipment_type_availability_idx" ON "Equipment"("type", "availability");
CREATE INDEX "Equipment_location_idx" ON "Equipment"("location");

ALTER TABLE "Equipment"
ADD CONSTRAINT "Equipment_ownerId_fkey"
FOREIGN KEY ("ownerId") REFERENCES "Farmer"("id")
ON DELETE RESTRICT ON UPDATE CASCADE;
