import {
  Injectable,
  BadRequestException,
  NotFoundException,
  ConflictException,
} from '@nestjs/common';

import { createHash, randomUUID } from 'crypto';

import { PrismaService } from '../prisma/prisma.service';
import { PaymentsService } from '../payments/payments.service';

import {
  QrCodeStatus,
  ReceivingAccountStatus,
  PaymentTransactionType,
  PaymentTransactionStatus,
} from '../generated/prisma/client';

import { PreviewRedemptionDto } from './dto/preview-redemption.dto';
import { ConfirmRedemptionDto } from './dto/confirm-redemption.dto';

@Injectable()
export class QrRedemptionService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly paymentsService: PaymentsService,
  ) {}

  private hashQrToken(token: string): string {
    return createHash('sha256').update(token).digest('hex');
  }

  async preview(userId: string, dto: PreviewRedemptionDto) {
    const tokenHash = this.hashQrToken(dto.qrToken);

    const qrCode = await this.prisma.qrCode.findUnique({
      where: {
        tokenHash,
      },
      include: {
        generator: {
          select: {
            id: true,
            name: true,
          },
        },
      },
    });

    if (!qrCode) {
      throw new NotFoundException('QR code not found or invalid.');
    }

    if (qrCode.generatorId === userId) {
      throw new BadRequestException('You cannot redeem your own QR code.');
    }

    if (qrCode.status !== QrCodeStatus.AVAILABLE) {
      throw new BadRequestException(
        'This QR code is no longer available for redemption.',
      );
    }

    if (qrCode.expiresAt <= new Date()) {
      throw new BadRequestException('This QR code has expired.');
    }

    return {
      qrCodeId: qrCode.id,
      amount: qrCode.amount,
      generatorName: qrCode.generator.name,
      expiresAt: qrCode.expiresAt,
      status: qrCode.status,
      message: 'QR code is available for redemption.',
    };
  }

  async confirm(userId: string, dto: ConfirmRedemptionDto) {
    const tokenHash = this.hashQrToken(dto.qrToken);

    const qrCode = await this.prisma.qrCode.findUnique({
      where: { tokenHash },
    });

    if (!qrCode) {
      throw new NotFoundException('QR code not found or invalid.');
    }

    if (qrCode.generatorId === userId) {
      throw new BadRequestException('You cannot redeem your own QR code.');
    }

    // Check whether this QR already has a payout transaction.
    const existingTransaction = await this.prisma.paymentTransaction.findUnique(
      {
        where: {
          idempotencyKey: `qr-redemption-${qrCode.id}`,
        },
      },
    );

    if (existingTransaction) {
      if (existingTransaction.userId !== userId) {
        throw new ConflictException(
          'This QR code is already being redeemed by another user.',
        );
      }

      if (existingTransaction.receivingAccountId !== dto.receivingAccountId) {
        throw new ConflictException(
          'This QR code already has a transaction with a different receiving account.',
        );
      }

      return {
        message: 'A redemption transaction already exists.',
        transaction: existingTransaction,
      };
    }

    // Verify that the receiving account belongs to the scanner.
    const receivingAccount = await this.prisma.receivingAccount.findFirst({
      where: {
        id: dto.receivingAccountId,
        userId,
        status: ReceivingAccountStatus.VERIFIED,
      },
    });

    if (!receivingAccount) {
      throw new BadRequestException(
        'The selected receiving account is invalid or not verified.',
      );
    }

    if (qrCode.status !== QrCodeStatus.AVAILABLE) {
      throw new ConflictException('This QR code is no longer available.');
    }

    if (qrCode.expiresAt <= new Date()) {
      throw new BadRequestException('This QR code has expired.');
    }

    const transactionNumber = `PAY-${randomUUID()}`;
    const idempotencyKey = `qr-redemption-${qrCode.id}`;

    try {
      const transaction = await this.prisma.$transaction(async (tx) => {
        // Reserve the QR only if it is still available.
        const reservation = await tx.qrCode.updateMany({
          where: {
            id: qrCode.id,
            status: QrCodeStatus.AVAILABLE,
            expiresAt: {
              gt: new Date(),
            },
          },
          data: {
            status: QrCodeStatus.PROCESSING,
            receiverId: userId,
            receivingAccountId: receivingAccount.id,
          },
        });

        if (reservation.count !== 1) {
          throw new ConflictException(
            'This QR code has already been reserved or expired.',
          );
        }

        // Create the payout transaction.
        return tx.paymentTransaction.create({
          data: {
            transactionNumber,
            type: PaymentTransactionType.PAYOUT,
            status: PaymentTransactionStatus.PROCESSING,
            provider: receivingAccount.provider,
            idempotencyKey,
            amount: qrCode.amount,
            serviceFee: 0,
            userId,
            qrCodeId: qrCode.id,
            receivingAccountId: receivingAccount.id,
            description: 'QR code redemption payout',
          },
        });
      });
      await this.paymentsService.initiatePayout(transaction.id);

      return {
        message: 'QR code reserved successfully. Payout processing is pending.',
        transaction,
      };
    } catch (error) {
      if (
        error instanceof ConflictException ||
        error instanceof BadRequestException
      ) {
        throw error;
      }

      // Another request may have created the transaction concurrently.
      const existing = await this.prisma.paymentTransaction.findUnique({
        where: { idempotencyKey },
      });

      if (existing) {
        if (
          existing.userId === userId &&
          existing.receivingAccountId === dto.receivingAccountId
        ) {
          return {
            message: 'A redemption transaction already exists.',
            transaction: existing,
          };
        }

        throw new ConflictException('This QR code is already being redeemed.');
      }

      throw error;
    }
  }
  async markPayoutSucceeded(transactionId: string, providerReference: string) {
    return this.prisma.$transaction(async (tx) => {
      const transaction = await tx.paymentTransaction.findUnique({
        where: { id: transactionId },
      });

      if (!transaction) {
        throw new NotFoundException('Payout transaction not found.');
      }

      if (transaction.status === PaymentTransactionStatus.SUCCEEDED) {
        return transaction;
      }

      if (
        transaction.status !== PaymentTransactionStatus.PROCESSING &&
        transaction.status !== PaymentTransactionStatus.REQUIRES_RECONCILIATION
      ) {
        throw new BadRequestException(
          'This transaction cannot be marked as successful.',
        );
      }

      const updated = await tx.paymentTransaction.update({
        where: { id: transactionId },
        data: {
          status: PaymentTransactionStatus.SUCCEEDED,
          providerReference,
        },
      });

      if (transaction.qrCodeId) {
        await tx.qrCode.update({
          where: { id: transaction.qrCodeId },
          data: {
            status: QrCodeStatus.REDEEMED,
            redeemedAt: new Date(),
          },
        });
      }

      return updated;
    });
  }
  async markPayoutFailed(transactionId: string) {
    return this.prisma.$transaction(async (tx) => {
      const transaction = await tx.paymentTransaction.findUnique({
        where: { id: transactionId },
      });

      if (!transaction) {
        throw new NotFoundException('Payout transaction not found.');
      }

      if (transaction.status === PaymentTransactionStatus.FAILED) {
        return transaction;
      }

      if (
        transaction.status !== PaymentTransactionStatus.PROCESSING &&
        transaction.status !== PaymentTransactionStatus.REQUIRES_RECONCILIATION
      ) {
        throw new BadRequestException(
          'This transaction cannot be marked as failed.',
        );
      }

      const updated = await tx.paymentTransaction.update({
        where: { id: transactionId },
        data: {
          status: PaymentTransactionStatus.FAILED,
        },
      });

      if (transaction.qrCodeId) {
        await tx.qrCode.update({
          where: { id: transaction.qrCodeId },
          data: {
            status: QrCodeStatus.AVAILABLE,
            receiverId: null,
            receivingAccountId: null,
          },
        });
      }

      return updated;
    });
  }

  async markPayoutForReconciliation(transactionId: string) {
    const transaction = await this.prisma.paymentTransaction.findUnique({
      where: { id: transactionId },
    });

    if (!transaction) {
      throw new NotFoundException('Payout transaction not found.');
    }

    if (
      transaction.status !== PaymentTransactionStatus.PROCESSING &&
      transaction.status !== PaymentTransactionStatus.REQUIRES_RECONCILIATION
    ) {
      throw new BadRequestException(
        'This transaction cannot be moved to reconciliation.',
      );
    }

    return this.prisma.paymentTransaction.update({
      where: { id: transactionId },
      data: {
        status: PaymentTransactionStatus.REQUIRES_RECONCILIATION,
      },
    });
  }
}
