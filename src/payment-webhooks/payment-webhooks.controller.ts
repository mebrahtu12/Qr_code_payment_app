import {
  Controller,
  Post,
  Req,
  HttpCode,
  HttpStatus,
  ServiceUnavailableException,
} from '@nestjs/common';

import type { RawBodyRequest } from '@nestjs/common';
import type { Request } from 'express';

import { PaymentWebhooksService } from './payment-webhooks.service';
import { PaymentWebhookVerificationService } from './payment-webhook-verification.service';

@Controller('payment-webhooks')
export class PaymentWebhooksController {
  constructor(
    private readonly paymentWebhooksService: PaymentWebhooksService,
    private readonly verificationService: PaymentWebhookVerificationService,
  ) {}

  @Post('telebirr')
  @HttpCode(HttpStatus.OK)
  async handleTelebirrWebhook(@Req() req: RawBodyRequest<Request>) {
    if (!req.rawBody) {
      throw new ServiceUnavailableException('Raw webhook body is unavailable.');
    }

    const verifiedEvent = await this.verificationService.verifyTelebirrWebhook(
      req.rawBody,
      req.headers,
    );

    return this.paymentWebhooksService.receiveAndProcess(verifiedEvent);
  }

  @Post('chapa')
  @HttpCode(HttpStatus.OK)
  async handleChapaWebhook(@Req() req: RawBodyRequest<Request>) {
    if (!req.rawBody) {
      throw new ServiceUnavailableException('Raw webhook body is unavailable.');
    }

    const verifiedEvent = await this.verificationService.verifyChapaWebhook(
      req.rawBody,
      req.headers,
    );

    return this.paymentWebhooksService.receiveAndProcess(verifiedEvent);
  }
}
