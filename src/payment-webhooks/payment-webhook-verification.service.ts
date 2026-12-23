import { Injectable, ServiceUnavailableException } from '@nestjs/common';

import type { VerifiedPaymentEvent } from './interfaces/verified-payment-event.interface';

@Injectable()
export class PaymentWebhookVerificationService {
  verifyTelebirrWebhook(
    rawBody: Buffer,
    headers: Record<string, string | string[] | undefined>,
  ): Promise<VerifiedPaymentEvent> {
    void rawBody;
    void headers;

    throw new ServiceUnavailableException(
      'Telebirr webhook signature verification is not configured.',
    );
  }

  verifyChapaWebhook(
    rawBody: Buffer,
    headers: Record<string, string | string[] | undefined>,
  ): Promise<VerifiedPaymentEvent> {
    void rawBody;
    void headers;

    throw new ServiceUnavailableException(
      'Chapa webhook signature verification is not configured.',
    );
  }
}
