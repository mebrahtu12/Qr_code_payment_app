import { Module } from '@nestjs/common';
import { QrRedemptionService } from './qr-redemption.service';
import { QrRedemptionController } from './qr-redemption.controller';
import { PrismaModule } from '../prisma/prisma.module';
import { PaymentsModule } from '../payments/payments.module';

@Module({
  imports: [PrismaModule, PaymentsModule],
  controllers: [QrRedemptionController],
  providers: [QrRedemptionService],
  exports: [QrRedemptionService],
})
export class QrRedemptionModule {}
