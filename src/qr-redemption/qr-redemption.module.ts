import { Module } from '@nestjs/common';
import { QrRedemptionService } from './qr-redemption.service';
import { QrRedemptionController } from './qr-redemption.controller';
import { PrismaModule } from '../prisma/prisma.module';

@Module({
  imports: [PrismaModule],
  controllers: [QrRedemptionController],
  providers: [QrRedemptionService],
  exports: [QrRedemptionService],
})
export class QrRedemptionModule {}
