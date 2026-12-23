import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import {
  PaymentProvider,
  PaymentTransactionStatus,
  PaymentTransactionType,
  QrBatchStatus,
  Prisma,
} from '../generated/prisma/client';
import { PaymentsService } from '../payments/payments.service';
import { QrBatchesService } from '../qr-batches/qr-batches.service';
import { QrRefundsService } from '../qr-refunds/qr-refunds.service';
import { QrRedemptionService } from '../qr-redemption/qr-redemption.service';

@Injectable()
export class PaymentReconciliationService {
  private readonly batchSize = 50;
  private readonly lockTimeoutMs = 10 * 60 * 1000;

  constructor(
    private readonly prisma: PrismaService,
    private readonly paymentsService: PaymentsService,
    private readonly qrBatchesService: QrBatchesService,
    private readonly qrRedemptionService: QrRedemptionService,
    private readonly qrRefundsService: QrRefundsService,
  ) {}
  /**
   * Claims transactions that need an authoritative provider status check.
   * A lock prevents multiple workers from claiming the same transaction.
   */
  async claimPendingReconciliations() {
    const now = new Date();

    const staleLockTime = new Date(now.getTime() - this.lockTimeoutMs);

    const candidates = await this.prisma.paymentTransaction.findMany({
      where: {
        status: PaymentTransactionStatus.REQUIRES_RECONCILIATION,
        AND: [
          {
            OR: [
              { nextReconciliationAt: null },
              { nextReconciliationAt: { lte: now } },
            ],
          },
          {
            OR: [
              { reconciliationLockedAt: null },
              { reconciliationLockedAt: { lt: staleLockTime } },
            ],
          },
        ],
      },
      select: {
        id: true,
      },
      orderBy: {
        updatedAt: 'asc',
      },
      take: this.batchSize,
    });

    type ClaimedTransaction = {
      id: string;
      transactionNumber: string;
      type: PaymentTransactionType;
      provider: PaymentProvider;
      providerReference: string | null;
      providerRequestId: string | null;
      amount: Prisma.Decimal;
      status: PaymentTransactionStatus;
      reconciliationAttempts: number;
      reconciliationLockedAt: Date | null;
    };

    const claimedTransactions: ClaimedTransaction[] = [];
    for (const candidate of candidates) {
      const claimed = await this.prisma.paymentTransaction.updateMany({
        where: {
          id: candidate.id,
          status: PaymentTransactionStatus.REQUIRES_RECONCILIATION,
          AND: [
            {
              OR: [
                { nextReconciliationAt: null },
                { nextReconciliationAt: { lte: now } },
              ],
            },
            {
              OR: [
                { reconciliationLockedAt: null },
                { reconciliationLockedAt: { lt: staleLockTime } },
              ],
            },
          ],
        },
        data: {
          reconciliationLockedAt: now,
          lastReconciliationAt: now,
          reconciliationAttempts: {
            increment: 1,
          },
        },
      });

      if (claimed.count !== 1) {
        continue;
      }

      const transaction = await this.prisma.paymentTransaction.findUnique({
        where: {
          id: candidate.id,
        },
        select: {
          id: true,
          transactionNumber: true,
          type: true,
          provider: true,
          providerReference: true,
          providerRequestId: true,
          amount: true,
          status: true,
          reconciliationAttempts: true,
          reconciliationLockedAt: true,
        },
      });

      if (transaction) {
        claimedTransactions.push(transaction);
      }
    }

    return claimedTransactions;
  }

  async scheduleRetry(
    transactionId: string,
    lockTime: Date,
    errorMessage: string,
  ) {
    const transaction = await this.prisma.paymentTransaction.findFirst({
      where: {
        id: transactionId,
        status: PaymentTransactionStatus.REQUIRES_RECONCILIATION,
        reconciliationLockedAt: lockTime,
      },
      select: {
        reconciliationAttempts: true,
      },
    });

    if (!transaction) {
      return false;
    }

    // Start at 1 minute, double each attempt, and cap at 6 hours.
    const delayMinutes = Math.min(
      60 * 6,
      2 ** Math.min(transaction.reconciliationAttempts - 1, 9),
    );

    const nextReconciliationAt = new Date(
      Date.now() + delayMinutes * 60 * 1000,
    );

    const result = await this.prisma.paymentTransaction.updateMany({
      where: {
        id: transactionId,
        status: PaymentTransactionStatus.REQUIRES_RECONCILIATION,
        reconciliationLockedAt: lockTime,
      },
      data: {
        reconciliationLockedAt: null,
        nextReconciliationAt,
        reconciliationError: errorMessage.slice(0, 1000),
      },
    });

    return result.count === 1;
  }
  async processPendingReconciliations() {
    const transactions = await this.claimPendingReconciliations();

    for (const transaction of transactions) {
      const lockTime = transaction.reconciliationLockedAt;

      if (!lockTime) {
        continue;
      }

      try {
        const result = await this.paymentsService.checkTransactionStatus(
          transaction.provider,
          {
            transactionNumber: transaction.transactionNumber,
            providerReference: transaction.providerReference,
            providerRequestId: transaction.providerRequestId,
            amount: transaction.amount.toString(),
            currency: 'ETB',
          },
        );

        // Pending or unknown is not proof of success or failure.
        if (result.status === 'PENDING' || result.status === 'UNKNOWN') {
          await this.scheduleRetry(
            transaction.id,
            lockTime,
            `Provider returned ${result.status}.`,
          );
          continue;
        }

        // Verify the provider's returned financial details.
        if (
          result.amount === null ||
          result.currency !== 'ETB' ||
          !new Prisma.Decimal(result.amount).equals(transaction.amount)
        ) {
          await this.scheduleRetry(
            transaction.id,
            lockTime,
            'Provider status response has a missing or mismatched amount/currency.',
          );
          continue;
        }

        if (result.status === 'SUCCESS') {
          if (transaction.type === PaymentTransactionType.COLLECTION) {
            const providerReference =
              result.providerReference ?? transaction.providerReference;

            if (!providerReference) {
              await this.scheduleRetry(
                transaction.id,
                lockTime,
                'Provider confirmed collection success but did not supply a reference.',
              );
              continue;
            }

            await this.qrBatchesService.markCollectionSucceeded(
              transaction.id,
              providerReference,
            );
          } else if (transaction.type === PaymentTransactionType.PAYOUT) {
            const providerReference =
              result.providerReference ?? transaction.providerReference;

            if (!providerReference) {
              await this.scheduleRetry(
                transaction.id,
                lockTime,
                'Provider confirmed payout success but did not supply a reference.',
              );
              continue;
            }

            await this.qrRedemptionService.markPayoutSucceeded(
              transaction.id,
              providerReference,
            );
          } else if (transaction.type === PaymentTransactionType.REFUND) {
            if (!result.providerReference) {
              await this.scheduleRetry(
                transaction.id,
                lockTime,
                'Provider confirmed refund success without a refund reference.',
              );
              continue;
            }

            await this.qrRefundsService.markRefundSucceeded(
              transaction.id,
              result.providerReference,
            );
          }

          await this.clearReconciliationState(transaction.id);
          continue;
        }

        if (result.status === 'FAILED') {
          if (transaction.type === PaymentTransactionType.COLLECTION) {
            await this.markCollectionFailed(transaction.id);
          } else if (transaction.type === PaymentTransactionType.PAYOUT) {
            await this.qrRedemptionService.markPayoutFailed(transaction.id);
          } else if (transaction.type === PaymentTransactionType.REFUND) {
            await this.qrRefundsService.markRefundFailed(transaction.id);
          }

          await this.clearReconciliationState(transaction.id);
          continue;
        }

        await this.scheduleRetry(
          transaction.id,
          lockTime,
          'Unhandled provider status returned by payment provider.',
        );
      } catch (error) {
        const message =
          error instanceof Error
            ? error.message
            : 'Unknown reconciliation error.';

        await this.scheduleRetry(transaction.id, lockTime, message);
      }
    }

    return {
      processed: transactions.length,
    };
  }

  private async markCollectionFailed(transactionId: string): Promise<void> {
    await this.prisma.$transaction(
      async (tx: Prisma.TransactionClient): Promise<void> => {
        const transaction = await tx.paymentTransaction.findUnique({
          where: { id: transactionId },
          select: {
            id: true,
            batchId: true,
            status: true,
          },
        });

        if (
          !transaction ||
          transaction.status !==
            PaymentTransactionStatus.REQUIRES_RECONCILIATION
        ) {
          return;
        }

        const updated = await tx.paymentTransaction.updateMany({
          where: {
            id: transactionId,
            status: PaymentTransactionStatus.REQUIRES_RECONCILIATION,
          },
          data: {
            status: PaymentTransactionStatus.FAILED,
            completedAt: new Date(),
          },
        });

        if (updated.count !== 1) {
          return;
        }

        if (transaction.batchId) {
          await tx.qrBatch.updateMany({
            where: {
              id: transaction.batchId,
              status: QrBatchStatus.PAYMENT_PENDING,
            },
            data: {
              status: QrBatchStatus.FAILED,
            },
          });
        }
      },
    );
  }
  private async clearReconciliationState(transactionId: string) {
    await this.prisma.paymentTransaction.update({
      where: { id: transactionId },
      data: {
        reconciliationLockedAt: null,
        nextReconciliationAt: null,
        reconciliationError: null,
      },
    });
  }
}
