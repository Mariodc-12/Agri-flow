import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { NotificationService } from '../notifications/notification.service';

import { lockFor } from '../common/user-lock';

const naira = (n: number) => `₦${Math.round(n).toLocaleString('en-NG')}`;
const MAX_ACTIVE = 10;

@Injectable()
export class AlertsService {
  private readonly log = new Logger('Alerts');
  constructor(private prisma: PrismaService, private notifications: NotificationService) {}

  async create(userId: string, body: any) {
    const crop = String(body?.crop ?? '').trim().slice(0, 60);
    const direction = String(body?.direction ?? '').toUpperCase();
    const target = Number(body?.target);
    if (crop.length < 2) throw new BadRequestException('Enter the crop name.');
    if (direction !== 'BELOW' && direction !== 'ABOVE') throw new BadRequestException('Choose Below or Above.');
    if (!Number.isFinite(target) || target <= 0 || target > 1e9) throw new BadRequestException('Enter a price greater than zero.');
    return this.prisma.$transaction(async (tx) => {
      await lockFor(tx, 'alerts:' + userId);
      const active = await tx.priceAlert.count({ where: { userId, active: true } });
      if (active >= MAX_ACTIVE) throw new BadRequestException(`You can have ${MAX_ACTIVE} active alerts. Delete one first.`);
      return tx.priceAlert.create({ data: { userId, crop, direction, target: Math.round(target) } });
    });
  }

  mine(userId: string) {
    return this.prisma.priceAlert.findMany({ where: { userId }, orderBy: { createdAt: 'desc' }, take: 50 });
  }

  async remove(userId: string, id: string) {
    const gone = await this.prisma.priceAlert.deleteMany({ where: { id, userId } });
    if (gone.count !== 1) throw new NotFoundException('Alert not found.');
    return { deleted: true };
  }

  /**
   * Runs after a new listing. BELOW fires when any available listing of the crop costs at most the target;
   * ABOVE fires when the average asking price reaches the target. Each alert fires once, then switches off.
   */
  async evaluateListing(listing: { crop: string; farmerId: string }) {
    try {
      const alerts = await this.prisma.priceAlert.findMany({
        where: { active: true, crop: { equals: listing.crop.trim(), mode: 'insensitive' }, userId: { not: listing.farmerId } },
        take: 200,
      });
      if (!alerts.length) return 0;
      const stats = await this.prisma.product.aggregate({
        where: { status: 'AVAILABLE', crop: { equals: listing.crop.trim(), mode: 'insensitive' } },
        _min: { price: true },
        _avg: { price: true },
      });
      const min = stats._min.price;
      const avg = stats._avg.price;
      let fired = 0;
      for (const a of alerts) {
        const hit = a.direction === 'BELOW' ? min !== null && min <= a.target : avg !== null && avg >= a.target;
        if (!hit) continue;
        const claimed = await this.prisma.priceAlert.updateMany({ where: { id: a.id, active: true }, data: { active: false, lastTriggeredAt: new Date() } });
        if (claimed.count !== 1) continue;
        fired++;
        const msg =
          a.direction === 'BELOW'
            ? `${a.crop} is now listed from ${naira(Number(min))}, at or under your ${naira(Number(a.target))} alert.`
            : `The average ${a.crop} asking price is now ${naira(Number(avg))}, above your ${naira(Number(a.target))} alert.`;
        await this.notifications.create(a.userId, msg, 'PRICE_ALERT').catch(() => undefined);
      }
      return fired;
    } catch (e: any) {
      this.log.warn('Alert check failed: ' + e?.message);
      return 0;
    }
  }
}
