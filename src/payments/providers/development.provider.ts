import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import type {
  PaymentProviderAdapter,
  InitiateCollectionInput,
  InitiateCollectionResult,
  InitiatePayoutInput,
  InitiatePayoutResult,
  CheckTransactionStatusInput,
  CheckTransactionStatusResult,
  InitiateRefundInput,
  InitiateRefundResult,
} from '../interfaces/payment-provider.interface';

type MockStatus = 'SUCCESS' | 'FAILED' | 'PENDING' | 'UNKNOWN';

@Injectable()
export class DevelopmentProvider implements PaymentProviderAdapter {
  readonly providerName = 'DEV_MOCK';

  private readonly transactions = new Map<
    string,
    {
      status: MockStatus;
      providerReference: string;
      amount: string;
      currency: 'ETB';
    }
  >();

  constructor(private readonly config: ConfigService) {}

  private getMockStatus(): MockStatus {
    const configured =
      this.config.get<string>('DEV_PAYMENT_OUTCOME') ?? 'SUCCESS';

    const allowed: MockStatus[] = ['SUCCESS', 'FAILED', 'PENDING', 'UNKNOWN'];

    return allowed.includes(configured as MockStatus)
      ? (configured as MockStatus)
      : 'SUCCESS';
  }

  private registerTransaction(transactionNumber: string, amount: string) {
    const status = this.getMockStatus();
    const providerReference = `DEV-${transactionNumber}`;

    this.transactions.set(transactionNumber, {
      status,
      providerReference,
      amount,
      currency: 'ETB',
    });

    return {
      status,
      providerReference,
    };
  }

  initiateCollection(
    input: InitiateCollectionInput,
  ): Promise<InitiateCollectionResult> {
    const result = this.registerTransaction(
      input.transactionNumber,
      input.amount,
    );

    return Promise.resolve({
      providerRequestId: `DEV-REQ-${input.transactionNumber}`,
      checkoutUrl: `http://localhost:5173/dev-payment/${encodeURIComponent(input.transactionNumber)}`,
      message: `Development collection simulated: ${result.status}`,
    });
  }

  initiatePayout(input: InitiatePayoutInput): Promise<InitiatePayoutResult> {
    const result = this.registerTransaction(
      input.transactionNumber,
      input.amount,
    );

    return Promise.resolve({
      providerRequestId: `DEV-PAYOUT-REQ-${input.transactionNumber}`,
      providerReference: result.providerReference,
      message: `Development payout simulated: ${result.status}`,
    });
  }

  initiateRefund(input: InitiateRefundInput): Promise<InitiateRefundResult> {
    const result = this.registerTransaction(
      input.transactionNumber,
      input.amount,
    );

    return Promise.resolve({
      providerRequestId: `DEV-REFUND-REQ-${input.transactionNumber}`,
      providerReference: result.providerReference,
      message: `Development refund simulated: ${result.status}`,
    });
  }

  checkTransactionStatus(
    input: CheckTransactionStatusInput,
  ): Promise<CheckTransactionStatusResult> {
    const transaction = this.transactions.get(input.transactionNumber);

    if (!transaction) {
      return Promise.resolve({
        status: 'UNKNOWN',
        providerReference: input.providerReference,
        amount: null,
        currency: null,
      });
    }

    return Promise.resolve({
      status: transaction.status,
      providerReference: transaction.providerReference,
      amount: transaction.amount,
      currency: transaction.currency,
    });
  }
}
