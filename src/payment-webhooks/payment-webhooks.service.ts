import {
  Injectable,
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';

import {
  PaymentTransactionStatus,
  PaymentTransactionType,
  QrBatchStatus,
  WebhookEventStatus,
  Prisma,
} from '../generated/prisma/client';

import { PrismaService } from '../prisma/prisma.service';
import { QrBatchesService } from '../qr-batches/qr-batches.service';
import { QrRedemptionService } from '../qr-redemption/qr-redemption.service';
import { QrRefundsService } from '../qr-refunds/qr-refunds.service';
import type { VerifiedPaymentEvent } from './interfaces/verified-payment-event.interface';

@Injectable()
export class PaymentWebhooksService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly qrBatchesService: QrBatchesService,
    private readonly qrRedemptionService: QrRedemptionService,
    private readonly qrRefundsService: QrRefundsService,
  ) {}

  private toMinorUnits(value: string): number {
    if (!/^\d+(\.\d{1,2})?$/.test(value)) {
      throw new BadRequestException('Invalid payment amount format.');
    }

    const [whole, fraction = ''] = value.split('.');

    return Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
  }

  /**
   * Call only after verifying the provider's webhook signature.
   */
  async receiveAndProcess(event: VerifiedPaymentEvent) {
    if (
      !event.providerEventId ||
      !event.transactionNumber ||
      !event.providerReference ||
      !event.amount
    ) {
      throw new BadRequestException(
        'Webhook event is missing required information.',
      );
    }

    if (event.currency !== 'ETB') {
      throw new BadRequestException('Unsupported payment currency.');
    }

    const existing = await this.prisma.paymentWebhookEvent.findUnique({
      where: {
        provider_providerEventId: {
          provider: event.provider,
          providerEventId: event.providerEventId,
        },
      },
    });
    if (existing) {
      if (existing.status === WebhookEventStatus.PROCESSED) {
        return {
          duplicate: true,
          processed: true,
          eventId: existing.id,
        };
      }

      if (existing.status === WebhookEventStatus.PROCESSING) {
        return {
          duplicate: true,
          processed: false,
          eventId: existing.id,
        };
      }

      if (existing.status === WebhookEventStatus.FAILED) {
        const retry = await this.prisma.paymentWebhookEvent.updateMany({
          where: {
            id: existing.id,
            status: WebhookEventStatus.FAILED,
          },
          data: {
            status: WebhookEventStatus.RECEIVED,
            errorMessage: null,
            processedAt: null,
          },
        });

        if (retry.count !== 1) {
          return {
            duplicate: true,
            processed: false,
            eventId: existing.id,
          };
        }

        try {
          const result = await this.processSavedEvent(existing.id, event);

          return {
            duplicate: true,
            processed: true,
            eventId: existing.id,
            result,
          };
        } catch (error) {
          await this.prisma.paymentWebhookEvent.updateMany({
            where: {
              id: existing.id,
              status: WebhookEventStatus.PROCESSING,
            },
            data: {
              status: WebhookEventStatus.FAILED,
              errorMessage:
                error instanceof Error
                  ? error.message.slice(0, 1000)
                  : 'Unknown webhook processing error.',
            },
          });

          throw error;
        }
      }

      return {
        duplicate: true,
        processed: false,
        eventId: existing.id,
      };
    }

    let savedEvent: {
      id: string;
      status: WebhookEventStatus;
    };

    try {
      savedEvent = await this.prisma.paymentWebhookEvent.create({
        data: {
          provider: event.provider,
          providerEventId: event.providerEventId,
          eventType: event.eventType,
          payload: event.payload as Prisma.InputJsonValue,
          status: WebhookEventStatus.RECEIVED,
        },
      });
    } catch (error) {
      const duplicate = await this.prisma.paymentWebhookEvent.findUnique({
        where: {
          provider_providerEventId: {
            provider: event.provider,
            providerEventId: event.providerEventId,
          },
        },
      });

      if (duplicate) {
        return {
          message: 'Webhook event was already received.',
          duplicate: true,
          eventId: duplicate.id,
          status: duplicate.status,
        };
      }

      throw error;
    }

    try {
      const result = await this.processSavedEvent(savedEvent.id, event);

      return {
        message: 'Webhook event processed.',
        duplicate: false,
        eventId: savedEvent.id,
        result,
      };
    } catch (error) {
      await this.prisma.paymentWebhookEvent.update({
        where: { id: savedEvent.id },
        data: {
          status: WebhookEventStatus.FAILED,
          errorMessage:
            error instanceof Error
              ? error.message.slice(0, 1000)
              : 'Unknown webhook processing error.',
        },
      });

      throw error;
    }
  }

  private async processSavedEvent(
    eventId: string,
    event: VerifiedPaymentEvent,
  ) {
    const reserved = await this.prisma.paymentWebhookEvent.updateMany({
      where: {
        id: eventId,
        status: WebhookEventStatus.RECEIVED,
      },
      data: {
        status: WebhookEventStatus.PROCESSING,
      },
    });

    if (reserved.count !== 1) {
      throw new ConflictException('Webhook event is already being processed.');
    }

    const transaction = await this.prisma.paymentTransaction.findUnique({
      where: {
        transactionNumber: event.transactionNumber,
      },
      include: {
        batch: true,
      },
    });

    if (!transaction) {
      throw new NotFoundException('Payment transaction was not found.');
    }

    if (transaction.provider !== event.provider) {
      throw new BadRequestException(
        'Webhook provider does not match the transaction provider.',
      );
    }

    if (
      this.toMinorUnits(transaction.amount.toString()) !==
      this.toMinorUnits(event.amount)
    ) {
      throw new BadRequestException(
        'Webhook amount does not match the transaction amount.',
      );
    }

    if (transaction.status === PaymentTransactionStatus.SUCCEEDED) {
      await this.finishEvent(eventId, transaction.id);

      return {
        message:
          'Transaction was already successful. No financial changes were made.',
        transactionNumber: transaction.transactionNumber,
      };
    }

    if (transaction.status === PaymentTransactionStatus.FAILED) {
      await this.finishEvent(eventId, transaction.id);

      return {
        message:
          'Transaction was already marked failed. No financial changes were made.',
        transactionNumber: transaction.transactionNumber,
      };
    }

    if (event.status === 'PENDING') {
      await this.finishEvent(eventId, transaction.id);

      return {
        message: 'Provider reports that payment is still pending.',
        transactionNumber: transaction.transactionNumber,
      };
    }

    if (
      transaction.status !== PaymentTransactionStatus.PENDING &&
      transaction.status !== PaymentTransactionStatus.PROCESSING &&
      transaction.status !== PaymentTransactionStatus.REQUIRES_RECONCILIATION
    ) {
      throw new ConflictException(
        'Transaction cannot be updated from its current status.',
      );
    }

    if (transaction.type === PaymentTransactionType.COLLECTION) {
      if (!transaction.batch) {
        throw new BadRequestException(
          'Collection transaction has no associated QR batch.',
        );
      }

      if (event.status === 'SUCCESS') {
        await this.qrBatchesService.markCollectionSucceeded(
          transaction.id,
          event.providerReference,
        );
      } else {
        await this.markCollectionFailed(transaction.id);
      }
    } else if (transaction.type === PaymentTransactionType.PAYOUT) {
      if (event.status === 'SUCCESS') {
        await this.qrRedemptionService.markPayoutSucceeded(
          transaction.id,
          event.providerReference,
        );
      } else {
        await this.qrRedemptionService.markPayoutFailed(transaction.id);
      }
    } else if (transaction.type === PaymentTransactionType.REFUND) {
      if (event.status === 'SUCCESS') {
        await this.qrRefundsService.markRefundSucceeded(
          transaction.id,
          event.providerReference,
        );
      } else {
        await this.qrRefundsService.markRefundFailed(transaction.id);
      }
    } else {
      throw new BadRequestException('Unsupported payment transaction type.');
    }

    await this.finishEvent(eventId, transaction.id);

    return {
      transactionNumber: transaction.transactionNumber,
      paymentStatus: event.status,
    };
  }

  private async markCollectionFailed(transactionId: string) {
    await this.prisma.$transaction(async (tx) => {
      const transaction = await tx.paymentTransaction.findUnique({
        where: { id: transactionId },
        include: { batch: true },
      });

      if (!transaction) {
        throw new NotFoundException('Collection transaction not found.');
      }

      if (transaction.status === PaymentTransactionStatus.SUCCEEDED) {
        throw new ConflictException(
          'A successful collection cannot be marked failed.',
        );
      }

      if (transaction.status === PaymentTransactionStatus.FAILED) {
        return;
      }

      const updated = await tx.paymentTransaction.updateMany({
        where: {
          id: transactionId,
          status: {
            in: [
              PaymentTransactionStatus.PENDING,
              PaymentTransactionStatus.PROCESSING,
              PaymentTransactionStatus.REQUIRES_RECONCILIATION,
            ],
          },
        },
        data: {
          status: PaymentTransactionStatus.FAILED,
        },
      });

      if (updated.count !== 1) {
        throw new ConflictException(
          'Collection transaction status changed during processing.',
        );
      }

      if (transaction.batch) {
        await tx.qrBatch.updateMany({
          where: {
            id: transaction.batch.id,
            status: QrBatchStatus.PAYMENT_PENDING,
          },
          data: {
            status: QrBatchStatus.FAILED,
          },
        });
      }
    });
  }

  private async finishEvent(eventId: string, transactionId: string) {
    await this.prisma.paymentWebhookEvent.update({
      where: { id: eventId },
      data: {
        transactionId,
        status: WebhookEventStatus.PROCESSED,
        processedAt: new Date(),
        errorMessage: null,
      },
    });
  }
}
