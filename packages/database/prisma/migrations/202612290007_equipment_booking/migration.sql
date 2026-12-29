CREATE TABLE "EquipmentBooking" (
  "id" TEXT NOT NULL,
  "equipmentId" TEXT NOT NULL,
  "renterId" TEXT NOT NULL,
  "ownerId" TEXT NOT NULL,
  "startDate" TIMESTAMP(3) NOT NULL,
  "endDate" TIMESTAMP(3) NOT NULL,
  "units" INTEGER NOT NULL,
  "totalAmount" DOUBLE PRECISION NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'REQUESTED',
  "note" TEXT,
  "ownerNote" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "EquipmentBooking_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "EquipmentBooking_equipmentId_status_idx" ON "EquipmentBooking"("equipmentId", "status");
CREATE INDEX "EquipmentBooking_renterId_idx" ON "EquipmentBooking"("renterId");
CREATE INDEX "EquipmentBooking_ownerId_status_idx" ON "EquipmentBooking"("ownerId", "status");
