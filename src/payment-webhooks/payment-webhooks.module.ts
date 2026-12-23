import { Module } from '@nestjs/common';

import { QrBatchesModule } from '../qr-batches/qr-batches.module';
import { QrRedemptionModule } from '../qr-redemption/qr-redemption.module';

import { PaymentWebhooksController } from './payment-webhooks.controller';
import { PaymentWebhooksService } from './payment-webhooks.service';
import { PaymentWebhookVerificationService } from './payment-webhook-verification.service';
import { PaymentReconciliationService } from './payment-reconciliation.service';
import { PaymentsModule } from '../payments/payments.module';
import { PaymentReconciliationWorker } from './payment-reconciliation.worker';
import { QrRefundsModule } from '../qr-refunds/qr-refunds.module';
@Module({
  imports: [
    QrBatchesModule,
    QrRedemptionModule,
    PaymentsModule,
    QrRefundsModule,
  ],
  controllers: [PaymentWebhooksController],
  providers: [
    PaymentWebhooksService,
    PaymentWebhookVerificationService,
    PaymentReconciliationService,
    PaymentReconciliationWorker,
  ],
  exports: [PaymentWebhooksService, PaymentReconciliationService],
})
export class PaymentWebhooksModule {}
