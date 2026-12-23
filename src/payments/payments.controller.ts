import { Controller, Get, Param, Req, UseGuards } from '@nestjs/common';

import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import type { AuthenticatedRequest } from '../auth/interfaces/authenticated-request.interface';

import { PaymentsService } from './payments.service';

@Controller('payments')
@UseGuards(JwtAuthGuard)
export class PaymentsController {
  constructor(private readonly paymentsService: PaymentsService) {}

  @Get(':transactionNumber')
  getPaymentStatus(
    @Req() req: AuthenticatedRequest,
    @Param('transactionNumber') transactionNumber: string,
  ) {
    return this.paymentsService.getPaymentStatus(
      req.user.userId,
      transactionNumber,
    );
  }
}
