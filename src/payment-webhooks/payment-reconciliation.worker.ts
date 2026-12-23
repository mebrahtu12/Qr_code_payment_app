import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';

import { PaymentReconciliationService } from './payment-reconciliation.service';

@Injectable()
export class PaymentReconciliationWorker {
  private isRunning = false;
  private readonly logger = new Logger(PaymentReconciliationWorker.name);

  constructor(
    private readonly reconciliationService: PaymentReconciliationService,
  ) {}

  @Cron(CronExpression.EVERY_MINUTE)
  async handleReconciliation(): Promise<void> {
    if (this.isRunning) {
      this.logger.warn(
        'Previous reconciliation run is still active. Skipping this run.',
      );
      return;
    }

    this.isRunning = true;

    try {
      const result =
        await this.reconciliationService.processPendingReconciliations();

      if (result.processed > 0) {
        this.logger.log(
          `Reconciliation checked ${result.processed} transaction(s).`,
        );
      }
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Unknown reconciliation error';

      this.logger.error(`Reconciliation worker failed: ${message}`);
    } finally {
      this.isRunning = false;
    }
  }
}
