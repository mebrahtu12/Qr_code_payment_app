import {
  Injectable,
  BadRequestException,
  NotFoundException,
  ConflictException,
} from '@nestjs/common';

import { randomUUID } from 'crypto';

import { PrismaService } from '../prisma/prisma.service';

import {
  PaymentTransactionStatus,
  PaymentTransactionType,
  QrBatchStatus,
  QrCodeStatus,
} from '../generated/prisma/client';

import { CreateQrBatchDto } from './dto/create-qr-batch.dto';
import { QrTokenService } from './qr-token.service';
import { PaymentsService } from '../payments/payments.service';

@Injectable()
export class QrBatchesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly qrTokenService: QrTokenService,
    private readonly paymentsService: PaymentsService,
  ) {}

  private readonly presetAmounts = [15, 20, 25, 30];

  private async getPricing(amount: number, quantity: number) {
    const config = await this.prisma.paymentConfiguration.upsert({
      where: { id: 'global' },
      create: { id: 'global' },
      update: {},
    });
    const minAmount = Number(config.minCustomAmount);
    const maxAmount = Number(config.maxCustomAmount);
    const feePercentage = Number(config.feePercentage);
    const fixedFeePerQr = Number(config.fixedFeePerQr);

    if (!Number.isFinite(amount) || amount <= 0) {
      throw new BadRequestException('Amount must be greater than zero');
    }

    const isPresetAmount = this.presetAmounts.includes(amount);

    if (!isPresetAmount && (amount < minAmount || amount > maxAmount)) {
      throw new BadRequestException(
        `Custom amount must be between ${minAmount} and ${maxAmount} ETB`,
      );
    }

    if (!Number.isInteger(quantity) || quantity < 1) {
      throw new BadRequestException('Quantity must be at least 1');
    }

    if (quantity > config.maxBatchQuantity) {
      throw new BadRequestException(
        `Maximum batch quantity is ${config.maxBatchQuantity}`,
      );
    }

    const faceValue = amount * quantity;

    const percentageFee = (faceValue * feePercentage) / 100;
    const fixedFee = fixedFeePerQr * quantity;

    const serviceFee = Number((percentageFee + fixedFee).toFixed(2));

    const totalAmount = Number((faceValue + serviceFee).toFixed(2));

    return {
      faceValue,
      serviceFee,
      totalAmount,
    };
  }
  async create(userId: string, dto: CreateQrBatchDto) {
    const amount = Number(dto.amountPerQr);

    const pricing = await this.getPricing(amount, dto.quantity);

    const batchNumber = `BATCH-${randomUUID()}`;
    const transactionNumber = `PAY-${randomUUID()}`;
    const idempotencyKey = `qr-collection-${randomUUID()}`;

    const result = await this.prisma.$transaction(async (tx) => {
      const batch = await tx.qrBatch.create({
        data: {
          batchNumber,
          userId,
          amountPerQr: amount.toFixed(2),
          quantity: dto.quantity,
          faceValue: pricing.faceValue,
          serviceFee: pricing.serviceFee,
          totalAmount: pricing.totalAmount,
          paymentProvider: dto.paymentProvider,
          status: QrBatchStatus.PAYMENT_PENDING,
        },
      });

      const transaction = await tx.paymentTransaction.create({
        data: {
          transactionNumber,
          type: PaymentTransactionType.COLLECTION,
          status: PaymentTransactionStatus.PENDING,
          provider: dto.paymentProvider,
          idempotencyKey,
          amount: pricing.totalAmount,
          serviceFee: pricing.serviceFee,
          userId,
          batchId: batch.id,
          description: `Payment for QR batch ${batchNumber}`,
        },
      });

      return { batch, transaction };
    });

    const payment = await this.paymentsService.initiateCollection(
      result.transaction.id,
    );

    return {
      message:
        'QR batch created. Complete the collection payment to generate your QR codes.',
      batch: result.batch,
      pricing,
      payment,
    };
  }

  async findAll(userId: string) {
    return this.prisma.qrBatch.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      include: {
        qrCodes: {
          select: {
            id: true,
            serialNumber: true,
            amount: true,
            status: true,
            expiresAt: true,
            redeemedAt: true,
          },
        },
        transactions: {
          select: {
            transactionNumber: true,
            type: true,
            status: true,
            amount: true,
            provider: true,
            createdAt: true,
          },
        },
      },
    });
  }

  async findOne(userId: string, batchId: string) {
    const batch = await this.prisma.qrBatch.findFirst({
      where: {
        id: batchId,
        userId,
      },
      include: {
        qrCodes: {
          where: {
            deletedAt: null,
          },
          orderBy: {
            generatedAt: 'asc',
          },
        },
        transactions: true,
      },
    });

    if (!batch) {
      throw new NotFoundException('QR batch not found.');
    }

    return {
      ...batch,
      qrCodes: batch.qrCodes.map((qrCode) => ({
        id: qrCode.id,
        serialNumber: qrCode.serialNumber,
        amount: qrCode.amount,
        status: qrCode.status,
        publicId: qrCode.publicId,
        expiresAt: qrCode.expiresAt,
        redeemedAt: qrCode.redeemedAt,
        token: qrCode.tokenEncrypted
          ? this.qrTokenService.decryptToken(qrCode.tokenEncrypted)
          : null,
      })),
    };
  }

  /**
   * Internal method.
   * Call this only after a verified provider callback
   * or trusted payment reconciliation confirms collection.
   *
   * Never expose this method as a normal user endpoint.
   */
  async markCollectionSucceeded(
    transactionId: string,
    providerReference: string,
  ) {
    const transaction = await this.prisma.paymentTransaction.findUnique({
      where: { id: transactionId },
      include: { batch: true },
    });

    if (!transaction || !transaction.batch) {
      throw new NotFoundException(
        'Collection transaction or QR batch not found.',
      );
    }

    if (transaction.type !== PaymentTransactionType.COLLECTION) {
      throw new BadRequestException('This is not a collection transaction.');
    }

    if (
      transaction.status === PaymentTransactionStatus.SUCCEEDED &&
      transaction.batch.status === QrBatchStatus.COMPLETED
    ) {
      return {
        message: 'Collection was already processed.',
        batchId: transaction.batchId,
      };
    }

    if (
      transaction.status !== PaymentTransactionStatus.PENDING &&
      transaction.status !== PaymentTransactionStatus.PROCESSING &&
      transaction.status !== PaymentTransactionStatus.REQUIRES_RECONCILIATION
    ) {
      throw new ConflictException(
        'Collection transaction cannot be completed from its current status.',
      );
    }

    const now = new Date();

    const config = await this.prisma.paymentConfiguration.upsert({
      where: { id: 'global' },
      create: { id: 'global' },
      update: {},
    });

    const expiryDays = config.qrExpiryDays;

    if (!Number.isInteger(expiryDays) || expiryDays < 1) {
      throw new BadRequestException('QR expiration configuration is invalid.');
    }

    const expiresAt = new Date(
      now.getTime() + expiryDays * 24 * 60 * 60 * 1000,
    );

    const issuedTokens: Array<{
      serialNumber: string;
      token: string;
    }> = [];

    await this.prisma.$transaction(async (tx) => {
      const updatedTransaction = await tx.paymentTransaction.updateMany({
        where: {
          id: transaction.id,
          status: {
            in: [
              PaymentTransactionStatus.PENDING,
              PaymentTransactionStatus.PROCESSING,
              PaymentTransactionStatus.REQUIRES_RECONCILIATION,
            ],
          },
        },
        data: {
          status: PaymentTransactionStatus.SUCCEEDED,
          providerReference,
          completedAt: now,
          reconciliationLockedAt: null,
          nextReconciliationAt: null,
          reconciliationError: null,
        },
      });

      if (updatedTransaction.count !== 1) {
        throw new ConflictException(
          'Collection transaction has already been processed.',
        );
      }

      const updatedBatch = await tx.qrBatch.updateMany({
        where: {
          id: transaction.batchId!,
          status: QrBatchStatus.PAYMENT_PENDING,
        },
        data: {
          status: QrBatchStatus.GENERATING,
          paidAt: now,
        },
      });

      if (updatedBatch.count !== 1) {
        throw new ConflictException('QR batch is not waiting for payment.');
      }

      for (let index = 0; index < transaction.batch!.quantity; index++) {
        const token = this.qrTokenService.generateToken();

        const serialNumber = `QR-${randomUUID()}`;

        await tx.qrCode.create({
          data: {
            serialNumber,
            batchId: transaction.batchId!,
            generatorId: transaction.userId,
            amount: transaction.batch!.amountPerQr,
            status: QrCodeStatus.AVAILABLE,
            publicId: randomUUID(),
            tokenHash: this.qrTokenService.hashToken(token),
            tokenEncrypted: this.qrTokenService.encryptToken(token),
            generatedAt: now,
            expiresAt,
          },
        });

        issuedTokens.push({
          serialNumber,
          token,
        });
      }

      await tx.qrBatch.update({
        where: { id: transaction.batchId! },
        data: {
          status: QrBatchStatus.COMPLETED,
        },
      });
    });

    return {
      message: 'Collection verified and QR codes generated.',
      batchId: transaction.batchId,
      quantity: issuedTokens.length,
      qrCodes: issuedTokens,
    };
  }
}
