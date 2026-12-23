import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';

import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import type { AuthenticatedRequest } from '../auth/interfaces/authenticated-request.interface';

import { CreateQrBatchDto } from './dto/create-qr-batch.dto';
import { QrBatchesService } from './qr-batches.service';

@Controller('qr-batches')
@UseGuards(JwtAuthGuard)
export class QrBatchesController {
  constructor(private readonly qrBatchesService: QrBatchesService) {}

  @Post()
  create(@Req() req: AuthenticatedRequest, @Body() dto: CreateQrBatchDto) {
    return this.qrBatchesService.create(req.user.userId, dto);
  }

  @Get()
  findAll(@Req() req: AuthenticatedRequest) {
    return this.qrBatchesService.findAll(req.user.userId);
  }

  @Get(':id')
  findOne(@Req() req: AuthenticatedRequest, @Param('id') id: string) {
    return this.qrBatchesService.findOne(req.user.userId, id);
  }
}
