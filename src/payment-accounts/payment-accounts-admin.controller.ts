import {
  Controller,
  Get,
  Patch,
  Param,
  Query,
  UseGuards,
} from '@nestjs/common';

import { PaymentAccountsService } from './payment-accounts.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { AdminGuard } from './guards/admin.guard';

@Controller('admin/payment-accounts')
@UseGuards(JwtAuthGuard, AdminGuard)
export class PaymentAccountsAdminController {
  constructor(
    private readonly paymentAccountsService: PaymentAccountsService,
  ) {}

  @Get('pending')
  getPendingAccounts() {
    return this.paymentAccountsService.getPendingAccounts();
  }

  @Patch(':id/verify')
  verifyAccount(@Param('id') id: string) {
    return this.paymentAccountsService.verifyAccount(id);
  }

  @Patch(':id/reject')
  rejectAccount(@Param('id') id: string) {
    return this.paymentAccountsService.rejectAccount(id);
  }
}
