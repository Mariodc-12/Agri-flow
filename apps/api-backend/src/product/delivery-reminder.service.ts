import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { SmsService } from '../notifications/sms.service';
import { NotificationService } from '../notifications/notification.service';
import { autoConfirmDays } from './product.service';

const HOUR = 3600 * 1000;

/**
 * Keeps paid deals moving: reminds the buyer to confirm delivery, nudges a seller who is late,
 * and confirms delivery automatically when the buyer stays silent (never when a dispute is open).
 * Auto-confirming only starts the payout queue; an admin still sends the money.
 */
@Injectable()
export class DeliveryReminderService implements OnModuleInit, OnModuleDestroy {
  private readonly log = new Logger('DeliveryReminder');
  private timer?: NodeJS.Timeout;
  private running = false;

  constructor(
    private prisma: PrismaService,
    private sms: SmsService,
    private notifications: NotificationService,
  ) {}

  onModuleInit() {
    this.timer = setInterval(() => void this.sweep(), 30 * 60 * 1000);
    this.timer.unref();
    setTimeout(() => void this.sweep(), 60_000).unref();
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  async sweep() {
    if (this.running) return;
    this.running = true;
    try {
      const now = Date.now();
      const deals = await this.prisma.transaction.findMany({
        where: { status: 'LOCKED', paymentStatus: 'PAID', disputeStatus: 'NONE' },
        include: { product: { select: { crop: true } }, buyer: { select: { phone: true } }, farmer: { select: { phone: true } } },
        take: 200,
      });
      for (const d of deals) {
        const crop = d.product.crop;
        if (d.shippedAt) {
          const waited = now - d.shippedAt.getTime();
          if (waited >= autoConfirmDays() * 24 * HOUR) {
            // The deal and the product change together or not at all.
            const claimed = await this.prisma.$transaction(async (tx) => {
              const done = await tx.transaction.updateMany({
                where: { id: d.id, status: 'LOCKED', paymentStatus: 'PAID', disputeStatus: 'NONE' },
                data: { status: 'COMPLETED', settlementStatus: 'PAYOUT_PENDING' },
              });
              if (done.count === 1) await tx.product.updateMany({ where: { id: d.productId }, data: { status: 'SOLD' } });
              return done;
            });
            if (claimed.count === 1) {
              await Promise.allSettled([
                this.notifications.create(d.buyerId, `Delivery of ${crop} was confirmed automatically because you did not respond.`, 'DELIVERY_AUTO_CONFIRMED'),
                this.notifications.create(d.farmerId, `Delivery of ${crop} was confirmed automatically. Your payout is being prepared.`, 'DELIVERY_AUTO_CONFIRMED'),
              ]);
              this.log.log(`Auto-confirmed delivery for deal ${d.id}`);
            }
          } else if (!d.deliveryReminderAt && waited >= 48 * HOUR) {
            const set = await this.prisma.transaction.updateMany({ where: { id: d.id, deliveryReminderAt: null }, data: { deliveryReminderAt: new Date() } });
            if (set.count === 1) {
              const msg = `Please confirm you received your ${crop}, or report a problem. It will be confirmed automatically soon.`;
              await Promise.allSettled([this.notifications.create(d.buyerId, msg, 'DELIVERY_REMINDER'), this.sms.sendSms(d.buyer.phone, 'AgriFlow: ' + msg)]);
            }
          }
        } else if (d.deliveryExpectedAt && !d.deliveryReminderAt && now - d.deliveryExpectedAt.getTime() >= 24 * HOUR) {
          const set = await this.prisma.transaction.updateMany({ where: { id: d.id, deliveryReminderAt: null }, data: { deliveryReminderAt: new Date() } });
          if (set.count === 1) {
            const msg = `Your delivery of ${crop} is overdue. Deliver it, then tap "Mark as delivered".`;
            await Promise.allSettled([this.notifications.create(d.farmerId, msg, 'DELIVERY_OVERDUE'), this.sms.sendSms(d.farmer.phone, 'AgriFlow: ' + msg)]);
          }
        }
      }
    } catch (e: any) {
      this.log.error('Delivery sweep failed: ' + e?.message);
    } finally {
      this.running = false;
    }
  }
}
