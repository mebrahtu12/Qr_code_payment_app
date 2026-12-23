import { Module } from '@nestjs/common';

import { PaymentAccountsController } from './payment-accounts.controller';
import { PaymentAccountsAdminController } from './payment-accounts-admin.controller';
import { PaymentAccountsService } from './payment-accounts.service';
import { AdminGuard } from './guards/admin.guard';
import { NotificationsModule } from '../notifications/notifications.module';

@Module({
  imports: [NotificationsModule],
  controllers: [PaymentAccountsController, PaymentAccountsAdminController],
  providers: [PaymentAccountsService, AdminGuard],
})
export class PaymentAccountsModule {}
