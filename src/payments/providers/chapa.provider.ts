import { Injectable, ServiceUnavailableException } from '@nestjs/common';

import type {
  InitiateCollectionInput,
  InitiateCollectionResult,
  PaymentProviderAdapter,
  CheckTransactionStatusInput,
  CheckTransactionStatusResult,
  InitiatePayoutInput,
  InitiatePayoutResult,
  InitiateRefundInput,
  InitiateRefundResult,
} from '../interfaces/payment-provider.interface';

@Injectable()
export class ChapaProvider implements PaymentProviderAdapter {
  readonly providerName = 'CHAPA';

  initiateCollection(
    input: InitiateCollectionInput,
  ): Promise<InitiateCollectionResult> {
    // Real Chapa API integration will go here.

    void input;

    throw new ServiceUnavailableException(
      'Chapa payment integration is not configured yet.',
    );
  }
  initiatePayout(input: InitiatePayoutInput): Promise<InitiatePayoutResult> {
    void input;

    throw new ServiceUnavailableException(
      'Payout integration is not configured yet.',
    );
  }
  checkTransactionStatus(
    input: CheckTransactionStatusInput,
  ): Promise<CheckTransactionStatusResult> {
    void input;

    throw new ServiceUnavailableException(
      'Chapa transaction status checking is not configured yet.',
    );
  }
  initiateRefund(input: InitiateRefundInput): Promise<InitiateRefundResult> {
    void input;

    throw new ServiceUnavailableException(
      'Chapa refund processing is not configured yet.',
    );
  }
}
