-- CreateEnum
CREATE TYPE "UserRole" AS ENUM ('USER', 'ADMIN');

-- CreateEnum
CREATE TYPE "UserStatus" AS ENUM ('ACTIVE', 'INACTIVE', 'SUSPENDED');

-- CreateEnum
CREATE TYPE "PaymentProvider" AS ENUM ('TELEBIRR', 'CHAPA', 'CBE_BIRR', 'AWASH', 'BANK', 'OTHER');

-- CreateEnum
CREATE TYPE "ReceivingAccountType" AS ENUM ('MOBILE_MONEY', 'BANK_ACCOUNT');

-- CreateEnum
CREATE TYPE "ReceivingAccountStatus" AS ENUM ('PENDING', 'VERIFIED', 'REJECTED', 'DISABLED');

-- CreateEnum
CREATE TYPE "QrBatchStatus" AS ENUM ('PAYMENT_PENDING', 'PAID', 'GENERATING', 'COMPLETED', 'FAILED');

-- CreateEnum
CREATE TYPE "QrCodeStatus" AS ENUM ('AVAILABLE', 'PROCESSING', 'REDEEMED', 'EXPIRED', 'BLOCKED');

-- CreateEnum
CREATE TYPE "PaymentTransactionType" AS ENUM ('COLLECTION', 'PAYOUT', 'REFUND');

-- CreateEnum
CREATE TYPE "PaymentTransactionStatus" AS ENUM ('PENDING', 'PROCESSING', 'SUCCEEDED', 'FAILED', 'REQUIRES_RECONCILIATION');

-- CreateTable
CREATE TABLE "User" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "email" TEXT,
    "phone" TEXT,
    "passwordHash" TEXT NOT NULL,
    "sex" TEXT,
    "role" "UserRole" NOT NULL DEFAULT 'USER',
    "status" "UserStatus" NOT NULL DEFAULT 'ACTIVE',
    "emailVerifiedAt" TIMESTAMP(3),
    "phoneVerifiedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ReceivingAccount" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "provider" "PaymentProvider" NOT NULL,
    "accountType" "ReceivingAccountType" NOT NULL,
    "accountName" TEXT NOT NULL,
    "accountNumber" TEXT NOT NULL,
    "bankName" TEXT,
    "status" "ReceivingAccountStatus" NOT NULL DEFAULT 'PENDING',
    "isDefault" BOOLEAN NOT NULL DEFAULT false,
    "verifiedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ReceivingAccount_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "QrBatch" (
    "id" TEXT NOT NULL,
    "batchNumber" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "amountPerQr" DECIMAL(18,2) NOT NULL,
    "quantity" INTEGER NOT NULL,
    "faceValue" DECIMAL(18,2) NOT NULL,
    "serviceFee" DECIMAL(18,2) NOT NULL,
    "totalAmount" DECIMAL(18,2) NOT NULL,
    "paymentProvider" "PaymentProvider" NOT NULL,
    "status" "QrBatchStatus" NOT NULL DEFAULT 'PAYMENT_PENDING',
    "paidAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "QrBatch_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "QrCode" (
    "id" TEXT NOT NULL,
    "serialNumber" TEXT NOT NULL,
    "batchId" TEXT NOT NULL,
    "generatorId" TEXT NOT NULL,
    "amount" DECIMAL(18,2) NOT NULL,
    "status" "QrCodeStatus" NOT NULL DEFAULT 'AVAILABLE',
    "publicId" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "receiverId" TEXT,
    "receivingAccountId" TEXT,
    "generatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "redeemedAt" TIMESTAMP(3),
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "QrCode_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PaymentTransaction" (
    "id" TEXT NOT NULL,
    "transactionNumber" TEXT NOT NULL,
    "type" "PaymentTransactionType" NOT NULL,
    "status" "PaymentTransactionStatus" NOT NULL DEFAULT 'PENDING',
    "provider" "PaymentProvider" NOT NULL,
    "providerReference" TEXT,
    "idempotencyKey" TEXT NOT NULL,
    "amount" DECIMAL(18,2) NOT NULL,
    "serviceFee" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "userId" TEXT NOT NULL,
    "batchId" TEXT,
    "qrCodeId" TEXT,
    "receivingAccountId" TEXT,
    "description" TEXT,
    "initiatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PaymentTransaction_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");

-- CreateIndex
CREATE UNIQUE INDEX "User_phone_key" ON "User"("phone");

-- CreateIndex
CREATE INDEX "User_status_idx" ON "User"("status");

-- CreateIndex
CREATE INDEX "User_createdAt_idx" ON "User"("createdAt");

-- CreateIndex
CREATE INDEX "ReceivingAccount_userId_idx" ON "ReceivingAccount"("userId");

-- CreateIndex
CREATE INDEX "ReceivingAccount_userId_isDefault_idx" ON "ReceivingAccount"("userId", "isDefault");

-- CreateIndex
CREATE INDEX "ReceivingAccount_status_idx" ON "ReceivingAccount"("status");

-- CreateIndex
CREATE UNIQUE INDEX "QrBatch_batchNumber_key" ON "QrBatch"("batchNumber");

-- CreateIndex
CREATE INDEX "QrBatch_userId_createdAt_idx" ON "QrBatch"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "QrBatch_status_idx" ON "QrBatch"("status");

-- CreateIndex
CREATE UNIQUE INDEX "QrCode_serialNumber_key" ON "QrCode"("serialNumber");

-- CreateIndex
CREATE UNIQUE INDEX "QrCode_publicId_key" ON "QrCode"("publicId");

-- CreateIndex
CREATE UNIQUE INDEX "QrCode_tokenHash_key" ON "QrCode"("tokenHash");

-- CreateIndex
CREATE INDEX "QrCode_generatorId_status_idx" ON "QrCode"("generatorId", "status");

-- CreateIndex
CREATE INDEX "QrCode_receiverId_idx" ON "QrCode"("receiverId");

-- CreateIndex
CREATE INDEX "QrCode_expiresAt_status_idx" ON "QrCode"("expiresAt", "status");

-- CreateIndex
CREATE INDEX "QrCode_batchId_idx" ON "QrCode"("batchId");

-- CreateIndex
CREATE UNIQUE INDEX "PaymentTransaction_transactionNumber_key" ON "PaymentTransaction"("transactionNumber");

-- CreateIndex
CREATE UNIQUE INDEX "PaymentTransaction_idempotencyKey_key" ON "PaymentTransaction"("idempotencyKey");

-- CreateIndex
CREATE UNIQUE INDEX "PaymentTransaction_qrCodeId_key" ON "PaymentTransaction"("qrCodeId");

-- CreateIndex
CREATE INDEX "PaymentTransaction_userId_createdAt_idx" ON "PaymentTransaction"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "PaymentTransaction_type_status_idx" ON "PaymentTransaction"("type", "status");

-- CreateIndex
CREATE INDEX "PaymentTransaction_providerReference_idx" ON "PaymentTransaction"("providerReference");

-- CreateIndex
CREATE INDEX "PaymentTransaction_batchId_idx" ON "PaymentTransaction"("batchId");

-- AddForeignKey
ALTER TABLE "ReceivingAccount" ADD CONSTRAINT "ReceivingAccount_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QrBatch" ADD CONSTRAINT "QrBatch_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QrCode" ADD CONSTRAINT "QrCode_batchId_fkey" FOREIGN KEY ("batchId") REFERENCES "QrBatch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QrCode" ADD CONSTRAINT "QrCode_generatorId_fkey" FOREIGN KEY ("generatorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QrCode" ADD CONSTRAINT "QrCode_receiverId_fkey" FOREIGN KEY ("receiverId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QrCode" ADD CONSTRAINT "QrCode_receivingAccountId_fkey" FOREIGN KEY ("receivingAccountId") REFERENCES "ReceivingAccount"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaymentTransaction" ADD CONSTRAINT "PaymentTransaction_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaymentTransaction" ADD CONSTRAINT "PaymentTransaction_batchId_fkey" FOREIGN KEY ("batchId") REFERENCES "QrBatch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaymentTransaction" ADD CONSTRAINT "PaymentTransaction_qrCodeId_fkey" FOREIGN KEY ("qrCodeId") REFERENCES "QrCode"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaymentTransaction" ADD CONSTRAINT "PaymentTransaction_receivingAccountId_fkey" FOREIGN KEY ("receivingAccountId") REFERENCES "ReceivingAccount"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
