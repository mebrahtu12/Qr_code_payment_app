import {
  Controller,
  Post,
  Get,
  Patch,
  Delete,
  Body,
  Param,
  Req,
  UseGuards,
} from '@nestjs/common';

import { PaymentAccountsService } from './payment-accounts.service';
import { CreatePaymentAccountDto } from './dto/create-payment-account.dto';
import { UpdatePaymentAccountDto } from './dto/update-payment-account.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import type { AuthenticatedRequest } from '../auth/interfaces/authenticated-request.interface';

@Controller('payment-accounts')
@UseGuards(JwtAuthGuard)
export class PaymentAccountsController {
  constructor(
    private readonly paymentAccountsService: PaymentAccountsService,
  ) {}

  @Post()
  create(
    @Req() req: AuthenticatedRequest,
    @Body() dto: CreatePaymentAccountDto,
  ) {
    return this.paymentAccountsService.create(req.user.userId, dto);
  }

  @Get()
  findAll(@Req() req: AuthenticatedRequest) {
    return this.paymentAccountsService.findAll(req.user.userId);
  }
  @Get('eligible')
  findEligibleForPayout(@Req() req: AuthenticatedRequest) {
    return this.paymentAccountsService.findEligibleForPayout(req.user.userId);
  }
  @Get(':id')
  findOne(@Req() req: AuthenticatedRequest, @Param('id') id: string) {
    return this.paymentAccountsService.findOne(req.user.userId, id);
  }

  @Patch(':id')
  update(
    @Req() req: AuthenticatedRequest,
    @Param('id') id: string,
    @Body() dto: UpdatePaymentAccountDto,
  ) {
    return this.paymentAccountsService.update(req.user.userId, id, dto);
  }

  @Patch(':id/default')
  setDefault(@Req() req: AuthenticatedRequest, @Param('id') id: string) {
    return this.paymentAccountsService.setDefault(req.user.userId, id);
  }

  @Delete(':id')
  disable(@Req() req: AuthenticatedRequest, @Param('id') id: string) {
    return this.paymentAccountsService.disable(req.user.userId, id);
  }
}
