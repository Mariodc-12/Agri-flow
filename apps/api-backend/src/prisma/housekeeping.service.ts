import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { PrismaService } from './prisma.service';

const DAY = 24 * 3600 * 1000;

/** Deletes SMS codes and password-reset links a week after they stop working. Nothing else is purged. */
@Injectable()
export class HousekeepingService implements OnModuleInit, OnModuleDestroy {
  private timer?: NodeJS.Timeout;

  constructor(private prisma: PrismaService) {}

  onModuleInit() {
    this.timer = setInterval(() => void this.purge(), DAY);
    this.timer.unref();
    void this.purge();
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  async purge() {
    const before = new Date(Date.now() - 7 * DAY);
    try {
      await this.prisma.phoneVerification.deleteMany({ where: { expiresAt: { lt: before } } });
      await this.prisma.passwordResetToken.deleteMany({ where: { expiresAt: { lt: before } } });
    } catch (e: any) {
      new Logger('Housekeeping').warn('Purge failed: ' + e?.message);
    }
  }
}
