CREATE TYPE "SaleChannel" AS ENUM ('WEBSITE', 'WHATSAPP', 'INSTAGRAM', 'WALK_IN');
CREATE TYPE "PaymentMethod" AS ENUM ('CASH', 'MOBILE_MONEY', 'BANK_TRANSFER');
ALTER TYPE "AdminAction" ADD VALUE 'ORDERS_RECORD_SALE';

ALTER TABLE "Order"
  ALTER COLUMN "customerId" DROP NOT NULL,
  ALTER COLUMN "deliveryRegionId" DROP NOT NULL,
  ADD COLUMN "channel" "SaleChannel" NOT NULL DEFAULT 'WEBSITE',
  ADD COLUMN "paymentMethod" "PaymentMethod",
  ADD COLUMN "recordedByName" TEXT,
  ADD COLUMN "clientRef" TEXT;

CREATE UNIQUE INDEX "Order_clientRef_key" ON "Order"("clientRef");
