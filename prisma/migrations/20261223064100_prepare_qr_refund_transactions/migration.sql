-- DropIndex
DROP INDEX "PaymentTransaction_qrCodeId_key";

-- AlterTable
ALTER TABLE "PaymentTransaction" ADD COLUMN     "originalTransactionId" TEXT;

-- CreateIndex
CREATE INDEX "PaymentTransaction_qrCodeId_idx" ON "PaymentTransaction"("qrCodeId");

-- CreateIndex
CREATE INDEX "PaymentTransaction_originalTransactionId_idx" ON "PaymentTransaction"("originalTransactionId");

-- AddForeignKey
ALTER TABLE "PaymentTransaction" ADD CONSTRAINT "PaymentTransaction_originalTransactionId_fkey" FOREIGN KEY ("originalTransactionId") REFERENCES "PaymentTransaction"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
