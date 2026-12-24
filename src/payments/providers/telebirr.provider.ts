import { Injectable, ServiceUnavailableException } from '@nestjs/common';

import type {
  InitiateCollectionInput,
  InitiateCollectionResult,
  PaymentProviderAdapter,
  CheckTransactionStatusInput,
  InitiatePayoutInput,
  InitiatePayoutResult,
  CheckTransactionStatusResult,
  InitiateRefundInput,
  InitiateRefundResult,
} from '../interfaces/payment-provider.interface';

@Injectable()
export class TelebirrProvider implements PaymentProviderAdapter {
  readonly providerName = 'TELEBIRR';

  initiateCollection(
    input: InitiateCollectionInput,
  ): Promise<InitiateCollectionResult> {
    // Real Telebirr merchant API integration will go here.
    // Never return a successful payment result without
    // an authoritative response from Telebirr.

    void input;

    throw new ServiceUnavailableException(
      'Telebirr payment integration is not configured yet.',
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
      'Telebirr transaction status checking is not configured yet.',
    );
  }
  initiateRefund(input: InitiateRefundInput): Promise<InitiateRefundResult> {
    void input;

    throw new ServiceUnavailableException(
      'Telebirr refund processing is not configured yet.',
    );
  }
}
