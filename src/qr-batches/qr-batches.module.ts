import { Module } from '@nestjs/common';

import { PaymentsModule } from '../payments/payments.module';

import { QrBatchesController } from './qr-batches.controller';
import { QrBatchesService } from './qr-batches.service';
import { QrTokenService } from './qr-token.service';

@Module({
  imports: [PaymentsModule],
  controllers: [QrBatchesController],
  providers: [QrBatchesService, QrTokenService],
  exports: [QrBatchesService],
})
export class QrBatchesModule {}
