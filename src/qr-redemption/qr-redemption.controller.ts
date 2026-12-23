import { Controller, Post, Body, Req, UseGuards } from '@nestjs/common';

import { QrRedemptionService } from './qr-redemption.service';
import { PreviewRedemptionDto } from './dto/preview-redemption.dto';
import { ConfirmRedemptionDto } from './dto/confirm-redemption.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';

import type { AuthenticatedRequest } from '../auth/interfaces/authenticated-request.interface';

@Controller('qr-redemption')
@UseGuards(JwtAuthGuard)
export class QrRedemptionController {
  constructor(private readonly qrRedemptionService: QrRedemptionService) {}

  @Post('preview')
  preview(@Req() req: AuthenticatedRequest, @Body() dto: PreviewRedemptionDto) {
    return this.qrRedemptionService.preview(req.user.userId, dto);
  }

  @Post('confirm')
  confirm(@Req() req: AuthenticatedRequest, @Body() dto: ConfirmRedemptionDto) {
    return this.qrRedemptionService.confirm(req.user.userId, dto);
  }
}
