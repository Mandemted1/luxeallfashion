-- DropIndex
DROP INDEX "Customer_phone_key";

-- AlterTable
ALTER TABLE "Order" ADD COLUMN     "contactName" TEXT,
ADD COLUMN     "contactPhone" TEXT;

