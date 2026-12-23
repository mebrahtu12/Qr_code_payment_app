import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';

import { QrRefundsService } from './qr-refunds.service';

@Injectable()
export class QrRefundsWorker {
  private readonly logger = new Logger(QrRefundsWorker.name);
  private isRunning = false;

  constructor(private readonly qrRefundsService: QrRefundsService) {}

  @Cron('0 * * * * *')
  async processExpiredQrCodes(): Promise<void> {
    if (this.isRunning) {
      return;
    }

    this.isRunning = true;

    try {
      await this.qrRefundsService.processExpiredQrCodes();

      this.logger.log('Expired QR refund processing completed.');
    } catch (error) {
      this.logger.error(
        'Expired QR refund processing failed.',
        error instanceof Error ? error.stack : String(error),
      );
    } finally {
      this.isRunning = false;
    }
  }
}
