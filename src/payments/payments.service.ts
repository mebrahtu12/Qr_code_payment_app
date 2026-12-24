import {
  Injectable,
  BadRequestException,
  NotFoundException,
  ConflictException,
  ServiceUnavailableException,
} from '@nestjs/common';

import { ConfigService } from '@nestjs/config';

import {
  PaymentProvider,
  PaymentTransactionStatus,
  PaymentTransactionType,
} from '../generated/prisma/client';
import type {
  CheckTransactionStatusInput,
  CheckTransactionStatusResult,
  InitiateRefundInput,
  InitiateRefundResult,
} from './interfaces/payment-provider.interface';
import { PrismaService } from '../prisma/prisma.service';

import { TelebirrProvider } from './providers/telebirr.provider';
import { ChapaProvider } from './providers/chapa.provider';
import { DevelopmentProvider } from './providers/development.provider';

@Injectable()
export class PaymentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    private readonly telebirrProvider: TelebirrProvider,
    private readonly chapaProvider: ChapaProvider,
    private readonly developmentProvider: DevelopmentProvider,
  ) {}

  private getProvider(provider: PaymentProvider) {
    switch (provider) {
      case PaymentProvider.TELEBIRR:
        return this.telebirrProvider;

      case PaymentProvider.CHAPA:
        return this.chapaProvider;

      case PaymentProvider.DEV_MOCK:
        if (this.config.get<string>('NODE_ENV') === 'production') {
          throw new ServiceUnavailableException(
            'Development mock payment provider is disabled in production.',
          );
        }
        return this.developmentProvider;

      default:
        throw new ServiceUnavailableException(
          `${provider} collection integration is not available yet.`,
        );
    }
  }

  async initiateCollection(transactionId: string) {
    const transaction = await this.prisma.paymentTransaction.findUnique({
      where: { id: transactionId },
    });

    if (!transaction) {
      throw new NotFoundException('Payment transaction not found.');
    }

    if (transaction.type !== PaymentTransactionType.COLLECTION) {
      throw new BadRequestException(
        'Only collection transactions can initiate checkout.',
      );
    }

    if (transaction.status === PaymentTransactionStatus.SUCCEEDED) {
      throw new ConflictException('This payment has already succeeded.');
    }

    if (transaction.status !== PaymentTransactionStatus.PENDING) {
      throw new ConflictException(
        'This payment is not available for a new initiation.',
      );
    }

    const provider = this.getProvider(transaction.provider);

    // Reserve initiation before contacting the provider.
    // The idempotency key is also sent to the provider.
    const reserved = await this.prisma.paymentTransaction.updateMany({
      where: {
        id: transaction.id,
        status: PaymentTransactionStatus.PENDING,
      },
      data: {
        status: PaymentTransactionStatus.PROCESSING,
      },
    });

    if (reserved.count !== 1) {
      throw new ConflictException('This payment is already being processed.');
    }

    const callbackBaseUrl = this.config.get<string>('PAYMENT_WEBHOOK_BASE_URL');

    if (!callbackBaseUrl) {
      await this.markForReconciliation(transaction.id);

      throw new ServiceUnavailableException(
        'Payment webhook URL is not configured.',
      );
    }

    try {
      const result = await provider.initiateCollection({
        transactionNumber: transaction.transactionNumber,
        idempotencyKey: transaction.idempotencyKey,
        amount: transaction.amount.toString(),
        currency: 'ETB',
        description: transaction.description ?? 'QR batch collection',
        callbackUrl: `${callbackBaseUrl.replace(/\/$/, '')}/payments/webhooks/${transaction.provider.toLowerCase()}`,
      });

      await this.prisma.paymentTransaction.update({
        where: { id: transaction.id },
        data: {
          providerRequestId: result.providerRequestId,
          providerCheckoutUrl: result.checkoutUrl,
        },
      });

      return {
        message: result.message,
        transactionNumber: transaction.transactionNumber,
        provider: transaction.provider,
        amount: transaction.amount,
        status: PaymentTransactionStatus.PROCESSING,
        checkoutUrl: result.checkoutUrl,
      };
    } catch (error) {
      // A network error does not prove that the provider
      // did not receive or process the payment request.
      await this.markForReconciliation(transaction.id);

      throw error;
    }
  }

  private async markForReconciliation(transactionId: string) {
    await this.prisma.paymentTransaction.updateMany({
      where: {
        id: transactionId,
        status: PaymentTransactionStatus.PROCESSING,
      },
      data: {
        status: PaymentTransactionStatus.REQUIRES_RECONCILIATION,
      },
    });
  }

  checkTransactionStatus(
    provider: PaymentProvider,
    input: CheckTransactionStatusInput,
  ): Promise<CheckTransactionStatusResult> {
    const adapter = this.getProvider(provider);

    return adapter.checkTransactionStatus(input);
  }

  initiateRefund(
    provider: PaymentProvider,
    input: InitiateRefundInput,
  ): Promise<InitiateRefundResult> {
    const adapter = this.getProvider(provider);

    return adapter.initiateRefund(input);
  }

  async initiatePayout(transactionId: string) {
    const transaction = await this.prisma.paymentTransaction.findUnique({
      where: { id: transactionId },
    });

    if (!transaction) {
      throw new NotFoundException('Payout transaction not found.');
    }

    if (transaction.type !== PaymentTransactionType.PAYOUT) {
      throw new BadRequestException(
        'Only payout transactions can initiate payouts.',
      );
    }

    if (transaction.status !== PaymentTransactionStatus.PROCESSING) {
      throw new ConflictException(
        'Payout transaction is not in a processing state.',
      );
    }

    if (!transaction.receivingAccountId) {
      throw new BadRequestException(
        'Payout transaction has no receiving account.',
      );
    }

    const receivingAccount = await this.prisma.receivingAccount.findUnique({
      where: { id: transaction.receivingAccountId },
    });

    if (!receivingAccount) {
      throw new NotFoundException('Receiving account not found.');
    }

    if (receivingAccount.status !== 'VERIFIED') {
      throw new BadRequestException('Receiving account is not verified.');
    }

    const provider = this.getProvider(transaction.provider);

    try {
      const result = await provider.initiatePayout({
        transactionNumber: transaction.transactionNumber,
        idempotencyKey: transaction.idempotencyKey,
        accountNumber: receivingAccount.accountNumber,
        accountHolderName: receivingAccount.accountName,
        amount: transaction.amount.toString(),
        currency: 'ETB',
        description: transaction.description ?? 'QR redemption payout',
      });

      return await this.prisma.paymentTransaction.update({
        where: { id: transaction.id },
        data: {
          providerRequestId: result.providerRequestId,
          providerReference: result.providerReference,
        },
      });
    } catch (error) {
      await this.prisma.paymentTransaction.updateMany({
        where: {
          id: transaction.id,
          status: PaymentTransactionStatus.PROCESSING,
        },
        data: {
          status: PaymentTransactionStatus.REQUIRES_RECONCILIATION,
          reconciliationError:
            error instanceof Error
              ? error.message.slice(0, 1000)
              : 'Unknown payout initiation error.',
          nextReconciliationAt: new Date(),
        },
      });

      throw error;
    }
  }

  async getPaymentStatus(userId: string, transactionNumber: string) {
    const transaction = await this.prisma.paymentTransaction.findFirst({
      where: {
        transactionNumber,
        userId,
      },
      select: {
        transactionNumber: true,
        type: true,
        status: true,
        provider: true,
        amount: true,
        providerRequestId: true,
        providerCheckoutUrl: true,
        createdAt: true,
        updatedAt: true,
      },
    });

    if (!transaction) {
      throw new NotFoundException('Payment transaction not found.');
    }

    return transaction;
  }
}
