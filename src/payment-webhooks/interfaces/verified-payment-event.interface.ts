import type { PaymentProvider } from '../../generated/prisma/client';

export type VerifiedPaymentStatus = 'SUCCESS' | 'FAILED' | 'PENDING';

export interface VerifiedPaymentEvent {
  provider: PaymentProvider;
  providerEventId: string;
  eventType: string;
  transactionNumber: string;
  providerReference: string;
  amount: string;
  currency: 'ETB';
  status: VerifiedPaymentStatus;

  // Store only the normalized, necessary event data.
  // Do not store passwords, secret keys, or authentication headers.
  payload: Record<string, unknown>;
}
