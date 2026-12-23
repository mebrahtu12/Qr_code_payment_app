import { Module } from '@nestjs/common';
import { PaymentsModule } from '../payments/payments.module';
import { QrRefundsService } from './qr-refunds.service';
import { QrRefundsWorker } from './qr-refunds-worker.service';

@Module({
  imports: [PaymentsModule],
  providers: [QrRefundsService, QrRefundsWorker],
  exports: [QrRefundsService],
})
export class QrRefundsModule {}
