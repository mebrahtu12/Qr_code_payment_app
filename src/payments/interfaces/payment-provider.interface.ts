export interface InitiateCollectionInput {
  transactionNumber: string;
  idempotencyKey: string;
  amount: string;
  currency: 'ETB';
  description: string;
  callbackUrl: string;
}

export interface InitiateCollectionResult {
  providerRequestId: string;
  checkoutUrl: string | null;
  message: string;
}
export interface PaymentProviderAdapter {
  readonly providerName: string;

  initiateCollection(
    input: InitiateCollectionInput,
  ): Promise<InitiateCollectionResult>;

  checkTransactionStatus(
    input: CheckTransactionStatusInput,
  ): Promise<CheckTransactionStatusResult>;
  initiateRefund(input: InitiateRefundInput): Promise<InitiateRefundResult>;

  initiatePayout(input: InitiatePayoutInput): Promise<InitiatePayoutResult>;
}
export interface CheckTransactionStatusInput {
  transactionNumber: string;
  providerReference: string | null;
  providerRequestId: string | null;
  amount: string;
  currency: 'ETB';
}

export type ProviderTransactionStatus =
  'SUCCESS' | 'FAILED' | 'PENDING' | 'UNKNOWN';

export interface CheckTransactionStatusResult {
  status: ProviderTransactionStatus;
  providerReference: string | null;
  amount: string | null;
  currency: string | null;
}

export interface InitiateRefundInput {
  transactionNumber: string;
  idempotencyKey: string;
  providerReference: string;
  amount: string;
  currency: 'ETB';
  description: string;
}

export interface InitiateRefundResult {
  providerRequestId: string;
  providerReference: string | null;
  message: string;
}
export interface InitiatePayoutInput {
  transactionNumber: string;
  idempotencyKey: string;
  accountNumber: string;
  accountHolderName: string;
  amount: string;
  currency: 'ETB';
  description: string;
}

export interface InitiatePayoutResult {
  providerRequestId: string;
  providerReference: string | null;
  message: string;
}
