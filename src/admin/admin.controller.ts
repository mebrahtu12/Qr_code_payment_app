import {
  Controller,
  Body,
  Get,
  Patch,
  Param,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';

import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import type { AuthenticatedRequest } from '../auth/interfaces/authenticated-request.interface';
import { AdminGuard } from '../payment-accounts/guards/admin.guard';
import { UpdatePaymentConfigurationDto } from './dto/update-payment-configuration.dto';

import { AdminService } from './admin.service';
import {
  PaymentTransactionStatus,
  PaymentTransactionType,
  QrBatchStatus,
} from 'src/generated/prisma/client';

@Controller('admin')
@UseGuards(JwtAuthGuard, AdminGuard)
export class AdminController {
  constructor(private readonly adminService: AdminService) {}

  @Get('dashboard/stats')
  getDashboardStats() {
    return this.adminService.getDashboardStats();
  }

  @Get('users')
  getUsers(
    @Query('page') page?: string,
    @Query('limit') limit?: string,
    @Query('search') search?: string,
  ) {
    return this.adminService.getUsers(
      Number(page) || 1,
      Number(limit) || 20,
      search,
    );
  }

  @Get('qr-batches')
  getQrBatches(
    @Query('page') page?: string,
    @Query('limit') limit?: string,
    @Query('status') status?: QrBatchStatus,
  ) {
    return this.adminService.getQrBatches(
      Number(page) || 1,
      Number(limit) || 20,
      status,
    );
  }

  @Get('transactions')
  getTransactions(
    @Query('page') page?: string,
    @Query('limit') limit?: string,
    @Query('type') type?: PaymentTransactionType,
    @Query('status') status?: PaymentTransactionStatus,
  ) {
    return this.adminService.getTransactions(
      Number(page) || 1,
      Number(limit) || 20,
      type,
      status,
    );
  }

  @Get('refunds')
  getRefundTransactions(
    @Query('page') page?: string,
    @Query('limit') limit?: string,
    @Query('status') status?: PaymentTransactionStatus,
  ) {
    return this.adminService.getRefundTransactions(
      Number(page) || 1,
      Number(limit) || 20,
      status,
    );
  }

  @Get('configuration')
  getPaymentConfiguration() {
    return this.adminService.getPaymentConfiguration();
  }

  @Patch('configuration')
  updatePaymentConfiguration(@Body() dto: UpdatePaymentConfigurationDto) {
    return this.adminService.updatePaymentConfiguration(dto);
  }

  @Patch('users/:id/suspend')
  suspendUser(@Param('id') id: string, @Req() request: AuthenticatedRequest) {
    return this.adminService.suspendUser(id, request.user.userId);
  }

  @Patch('users/:id/activate')
  activateUser(@Param('id') id: string) {
    return this.adminService.activateUser(id);
  }
}
