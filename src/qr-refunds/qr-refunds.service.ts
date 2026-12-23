import {
  Injectable,
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';

import { randomUUID } from 'crypto';

import {
  PaymentTransactionStatus,
  PaymentTransactionType,
  QrCodeStatus,
} from '../generated/prisma/client';

import { PrismaService } from '../prisma/prisma.service';
import { PaymentsService } from '../payments/payments.service';

@Injectable()
export class QrRefundsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly paymentsService: PaymentsService,
  ) {}

  async createRefundTransaction(qrCodeId: string) {
    const qrCode = await this.prisma.qrCode.findUnique({
      where: { id: qrCodeId },
    });

    if (!qrCode) {
      throw new NotFoundException('QR code was not found.');
    }

    if (qrCode.status !== QrCodeStatus.EXPIRED || qrCode.redeemedAt !== null) {
      throw new BadRequestException(
        'This QR code is not eligible for a refund.',
      );
    }

    const idempotencyKey = `qr-refund-${qrCode.id}`;

    const existingRefund = await this.prisma.paymentTransaction.findUnique({
      where: { idempotencyKey },
    });

    if (existingRefund) {
      return existingRefund;
    }

    const originalTransaction = await this.prisma.paymentTransaction.findFirst({
      where: {
        batchId: qrCode.batchId,
        type: PaymentTransactionType.COLLECTION,
        status: PaymentTransactionStatus.SUCCEEDED,
      },
      orderBy: {
        completedAt: 'desc',
      },
    });

    if (!originalTransaction) {
      throw new NotFoundException(
        'Original successful collection transaction was not found.',
      );
    }

    if (!originalTransaction.providerReference) {
      throw new ConflictException(
        'Original collection has no provider reference. Refund cannot be initiated.',
      );
    }

    try {
      return await this.prisma.paymentTransaction.create({
        data: {
          transactionNumber: `REF-${randomUUID()}`,
          type: PaymentTransactionType.REFUND,
          status: PaymentTransactionStatus.PENDING,
          provider: originalTransaction.provider,
          idempotencyKey,
          amount: qrCode.amount,
          serviceFee: 0,
          userId: qrCode.generatorId,
          batchId: qrCode.batchId,
          qrCodeId: qrCode.id,
          originalTransactionId: originalTransaction.id,
          description: `Refund for expired QR code ${qrCode.serialNumber}`,
        },
      });
    } catch (error) {
      const duplicate = await this.prisma.paymentTransaction.findUnique({
        where: { idempotencyKey },
      });

      if (duplicate) {
        return duplicate;
      }

      throw error;
    }
  }

  async processRefundTransaction(refundTransactionId: string) {
    const refundTransaction = await this.prisma.paymentTransaction.findUnique({
      where: {
        id: refundTransactionId,
      },
      include: {
        originalTransaction: true,
      },
    });

    if (!refundTransaction) {
      throw new NotFoundException('Refund transaction was not found.');
    }
    if (refundTransaction.status !== PaymentTransactionStatus.PENDING) {
      throw new ConflictException(
        'Refund transaction is not in a pending state.',
      );
    }

    if (refundTransaction.type !== PaymentTransactionType.REFUND) {
      throw new BadRequestException(
        'The transaction is not a refund transaction.',
      );
    }

    const originalTransaction = refundTransaction.originalTransaction;

    if (
      !originalTransaction ||
      originalTransaction.status !== PaymentTransactionStatus.SUCCEEDED ||
      !originalTransaction.providerReference
    ) {
      throw new ConflictException(
        'The original collection transaction is not eligible for refund.',
      );
    }

    const reserved = await this.prisma.paymentTransaction.updateMany({
      where: {
        id: refundTransactionId,
        type: PaymentTransactionType.REFUND,
        status: PaymentTransactionStatus.PENDING,
      },
      data: {
        status: PaymentTransactionStatus.PROCESSING,
      },
    });

    if (reserved.count !== 1) {
      throw new ConflictException(
        'Refund transaction is already being processed.',
      );
    }

    try {
      const providerResult = await this.paymentsService.initiateRefund(
        refundTransaction.provider,
        {
          transactionNumber: refundTransaction.transactionNumber,
          idempotencyKey: refundTransaction.idempotencyKey,
          providerReference: originalTransaction.providerReference,
          amount: refundTransaction.amount.toString(),
          currency: 'ETB',
          description:
            refundTransaction.description ?? 'Refund for expired QR code',
        },
      );

      return await this.prisma.paymentTransaction.update({
        where: {
          id: refundTransaction.id,
        },
        data: {
          providerRequestId: providerResult.providerRequestId,
          providerReference: providerResult.providerReference,
          status: PaymentTransactionStatus.PROCESSING,
        },
      });
    } catch (error) {
      await this.prisma.paymentTransaction.updateMany({
        where: {
          id: refundTransaction.id,
          status: PaymentTransactionStatus.PROCESSING,
        },
        data: {
          status: PaymentTransactionStatus.REQUIRES_RECONCILIATION,
          reconciliationError:
            error instanceof Error
              ? error.message.slice(0, 1000)
              : 'Unknown refund initiation error.',
          nextReconciliationAt: new Date(),
        },
      });

      throw error;
    }
  }
  async markRefundSucceeded(transactionId: string, providerReference: string) {
    const updated = await this.prisma.paymentTransaction.updateMany({
      where: {
        id: transactionId,
        type: PaymentTransactionType.REFUND,
        status: {
          in: [
            PaymentTransactionStatus.PROCESSING,
            PaymentTransactionStatus.REQUIRES_RECONCILIATION,
          ],
        },
      },
      data: {
        status: PaymentTransactionStatus.SUCCEEDED,
        providerReference,
        completedAt: new Date(),
        reconciliationLockedAt: null,
        nextReconciliationAt: null,
        reconciliationError: null,
      },
    });

    if (updated.count === 1) {
      return {
        success: true,
        message: 'Refund marked as successful.',
      };
    }

    const existing = await this.prisma.paymentTransaction.findUnique({
      where: { id: transactionId },
      select: {
        type: true,
        status: true,
      },
    });

    if (
      existing?.type === PaymentTransactionType.REFUND &&
      existing.status === PaymentTransactionStatus.SUCCEEDED
    ) {
      return {
        success: true,
        message: 'Refund was already marked as successful.',
      };
    }

    throw new ConflictException(
      'Refund transaction cannot be marked successful from its current status.',
    );
  }

  async markRefundFailed(transactionId: string) {
    const updated = await this.prisma.paymentTransaction.updateMany({
      where: {
        id: transactionId,
        type: PaymentTransactionType.REFUND,
        status: {
          in: [
            PaymentTransactionStatus.PROCESSING,
            PaymentTransactionStatus.REQUIRES_RECONCILIATION,
          ],
        },
      },
      data: {
        status: PaymentTransactionStatus.FAILED,
        completedAt: new Date(),
        reconciliationLockedAt: null,
        nextReconciliationAt: null,
        reconciliationError: null,
      },
    });

    if (updated.count === 1) {
      return {
        success: true,
        message: 'Refund marked as failed.',
      };
    }

    const existing = await this.prisma.paymentTransaction.findUnique({
      where: { id: transactionId },
      select: {
        type: true,
        status: true,
      },
    });

    if (
      existing?.type === PaymentTransactionType.REFUND &&
      existing.status === PaymentTransactionStatus.FAILED
    ) {
      return {
        success: true,
        message: 'Refund was already marked as failed.',
      };
    }

    throw new ConflictException(
      'Refund transaction cannot be marked failed from its current status.',
    );
  }

  async processExpiredQrCodes(): Promise<void> {
    const now = new Date();

    // Step 1: Expire unused QR codes whose expiration date has passed.
    await this.prisma.qrCode.updateMany({
      where: {
        status: QrCodeStatus.AVAILABLE,
        expiresAt: {
          lte: now,
        },
        redeemedAt: null,
      },
      data: {
        status: QrCodeStatus.EXPIRED,
      },
    });

    // Step 2: Find expired QR codes that:
    // - Have no refund transaction yet, OR
    // - Have a refund transaction that is still PENDING.
    //
    // Processing and reconciliation states are handled separately.
    const expiredQrCodes = await this.prisma.qrCode.findMany({
      where: {
        status: QrCodeStatus.EXPIRED,
        redeemedAt: null,
        OR: [
          {
            transactions: {
              none: {
                type: PaymentTransactionType.REFUND,
              },
            },
          },
          {
            transactions: {
              some: {
                type: PaymentTransactionType.REFUND,
                status: PaymentTransactionStatus.PENDING,
              },
            },
          },
        ],
      },
      select: {
        id: true,
      },
      take: 50,
    });

    // Step 3: Create and initiate refunds.
    for (const qrCode of expiredQrCodes) {
      try {
        const refundTransaction = await this.createRefundTransaction(qrCode.id);

        // Only pending refunds should be initiated.
        if (refundTransaction.status === PaymentTransactionStatus.PENDING) {
          await this.processRefundTransaction(refundTransaction.id);
        }
      } catch (error) {
        console.error(
          `Failed to process refund for QR code ${qrCode.id}:`,
          error,
        );
      }
    }
  }
}
