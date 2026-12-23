-- CreateTable
CREATE TABLE "PaymentConfiguration" (
    "id" TEXT NOT NULL DEFAULT 'global',
    "minCustomAmount" DECIMAL(18,2) NOT NULL DEFAULT 5,
    "maxCustomAmount" DECIMAL(18,2) NOT NULL DEFAULT 5000,
    "feePercentage" DECIMAL(5,2) NOT NULL DEFAULT 0,
    "fixedFeePerQr" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "qrExpiryDays" INTEGER NOT NULL DEFAULT 30,
    "expiryWarningDays" INTEGER NOT NULL DEFAULT 5,
    "maxBatchQuantity" INTEGER NOT NULL DEFAULT 15,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PaymentConfiguration_pkey" PRIMARY KEY ("id")
);
