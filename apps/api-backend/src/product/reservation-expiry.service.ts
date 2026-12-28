import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { SmsService } from '../notifications/sms.service';
import { NotificationService } from '../notifications/notification.service';

/** Hours a buyer has to pay after an offer is accepted (PAYMENT_WINDOW_HOURS, default 24). */
export function paymentWindowMs(): number {
  const hours = Number(process.env.PAYMENT_WINDOW_HOURS);
  return (Number.isFinite(hours) && hours > 0 ? hours : 24) * 60 * 60 * 1000;
}

@Injectable()
export class ReservationExpiryService implements OnModuleInit, OnModuleDestroy {
  private readonly log = new Logger('ReservationExpiry');
  private timer?: NodeJS.Timeout;
  private lastSweep = 0;
  private running = false;

  constructor(
    private prisma: PrismaService,
    private sms: SmsService,
    private notifications: NotificationService,
  ) {}

  onModuleInit() {
    this.timer = setInterval(() => void this.sweep(), 10 * 60 * 1000);
    this.timer.unref();
    void this.sweep();
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  /** Cheap on-demand sweep so expiry also happens after the free-tier API wakes from sleep. */
  async sweepIfStale() {
    if (Date.now() - this.lastSweep > 60_000) await this.sweep();
  }

  /** Releases accepted-but-unpaid reservations whose payment deadline has passed. Safe to run concurrently. */
  async sweep(): Promise<number> {
    if (this.running) return 0;
    this.running = true;
    this.lastSweep = Date.now();
    let expired = 0;
    try {
      const due = await this.prisma.transaction.findMany({
        where: { status: 'AWAITING_PAYMENT', paymentStatus: 'UNPAID', paymentDueAt: { lt: new Date() } },
        include: { product: { select: { crop: true } }, buyer: { select: { phone: true } }, farmer: { select: { phone: true } } },
        take: 100,
      });
      for (const deal of due) {
        const released = await this.prisma.$transaction(async (tx: any) => {
          // Guarded update: only one sweeper (or a concurrent cancel/payment) can win.
          const claimed = await tx.transaction.updateMany({
            where: { id: deal.id, status: 'AWAITING_PAYMENT', paymentStatus: 'UNPAID', paymentDueAt: { lt: new Date() } },
            data: { status: 'EXPIRED' },
          });
          if (claimed.count !== 1) return false;
          await tx.product.updateMany({
            where: { id: deal.productId, status: 'RESERVED_AWAITING_PAYMENT' },
            data: { status: 'AVAILABLE' },
          });
          return true;
        });
        if (!released) continue;
        expired++;
        const msg = `The reservation for ${deal.product.crop} expired because payment was not completed in time. The listing is available again.`;
        await Promise.allSettled([
          this.notifications.create(deal.buyerId, msg, 'RESERVATION_EXPIRED'),
          this.notifications.create(deal.farmerId, msg, 'RESERVATION_EXPIRED'),
          this.sms.sendSms(deal.buyer.phone, 'AgriFlow: ' + msg),
          this.sms.sendSms(deal.farmer.phone, 'AgriFlow: ' + msg),
        ]);
      }
      if (expired) this.log.log(`Released ${expired} expired reservation(s).`);
    } catch (e: any) {
      this.log.error('Reservation sweep failed: ' + e?.message);
    } finally {
      this.running = false;
    }
    return expired;
  }
}
