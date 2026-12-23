import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { PrismaModule } from './prisma/prisma.module';
import { AuthModule } from './auth/auth.module';
import { PaymentAccountsModule } from './payment-accounts/payment-accounts.module';
import { NotificationsModule } from './notifications/notifications.module';
import { QrRedemptionModule } from './qr-redemption/qr-redemption.module';
import { QrBatchesModule } from './qr-batches/qr-batches.module';
import { PaymentsModule } from './payments/payments.module';
import { PaymentWebhooksModule } from './payment-webhooks/payment-webhooks.module';
import { ScheduleModule } from '@nestjs/schedule';
import { QrRefundsService } from './qr-refunds/qr-refunds.service';
import { QrRefundsModule } from './qr-refunds/qr-refunds.module';

@Module({
  imports: [
    ScheduleModule.forRoot(),
    ConfigModule.forRoot({
      isGlobal: true,
    }),
    PrismaModule,
    AuthModule,
    PaymentAccountsModule,
    NotificationsModule,
    QrRedemptionModule,
    QrBatchesModule,
    PaymentsModule,
    PaymentWebhooksModule,
    QrRefundsModule,
  ],
  providers: [QrRefundsService],
})
export class AppModule {}
