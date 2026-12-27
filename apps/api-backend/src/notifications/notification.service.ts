import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class NotificationService {
  constructor(private prisma: PrismaService) {}

  async create(farmerId: string, message: string, type: string) {
    return this.prisma.notification.create({
      data: { farmerId, message, type },
    });
  }

  async getForFarmer(farmerId: string) {
    return this.prisma.notification.findMany({
      where: { farmerId },
      orderBy: { createdAt: 'desc' },
    });
  }

  async markAllRead(farmerId: string) {
    return this.prisma.notification.updateMany({
      where: { farmerId, read: false },
      data: { read: true },
    });
  }

  async getUnreadCount(farmerId: string) {
    return this.prisma.notification.count({
      where: { farmerId, read: false },
    });
  }
}