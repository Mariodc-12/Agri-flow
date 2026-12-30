import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { PaymentsService } from './payments.service';

/** Every 5 minutes: re-checks stuck payouts and, only when AUTO_PAYOUT=true, sends small ones. */
@Injectable()
export class PayoutSweeper implements OnModuleInit, OnModuleDestroy {
  private readonly log = new Logger('PayoutSweeper');
  private timer?: NodeJS.Timeout;
  private running = false;

  constructor(private readonly payments: PaymentsService) {}

  onModuleInit() {
    this.timer = setInterval(() => void this.run(), 5 * 60 * 1000);
    this.timer.unref();
    setTimeout(() => void this.run(), 90_000).unref();
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  async run() {
    if (this.running) return;
    this.running = true;
    try {
      await this.payments.sweepPayouts();
    } catch (e: any) {
      this.log.error('Payout sweep failed: ' + e?.message);
    } finally {
      this.running = false;
    }
  }
}
