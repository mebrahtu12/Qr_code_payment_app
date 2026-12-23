-- AlterTable
ALTER TABLE "PaymentTransaction" ADD COLUMN     "lastReconciliationAt" TIMESTAMP(3),
ADD COLUMN     "nextReconciliationAt" TIMESTAMP(3),
ADD COLUMN     "reconciliationAttempts" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "reconciliationError" TEXT,
ADD COLUMN     "reconciliationLockedAt" TIMESTAMP(3);

-- CreateIndex
CREATE INDEX "PaymentTransaction_status_nextReconciliationAt_idx" ON "PaymentTransaction"("status", "nextReconciliationAt");

-- CreateIndex
CREATE INDEX "PaymentTransaction_reconciliationLockedAt_idx" ON "PaymentTransaction"("reconciliationLockedAt");
