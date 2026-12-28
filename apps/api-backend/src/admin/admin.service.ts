import { ForbiddenException, Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class AdminService {
  constructor(private readonly prisma: PrismaService) {}

  private async assertAdmin(adminId: string) {
    const admin = await this.prisma.farmer.findUnique({
      where: { id: adminId },
      select: { id: true, isAdmin: true },
    });
    if (!admin?.isAdmin) throw new ForbiddenException('Administrator access required.');
  }

  async overview(adminId: string) {
    await this.assertAdmin(adminId);
    const [
      totalUsers,
      totalFarmers,
      totalListings,
      activeListings,
      totalMachinery,
      availableMachinery,
      totalTransactions,
      pendingTransactions,
      lockedTransactions,
      completedTransactions,
      totalVolume,
      earnedFees,
      recentTransactions,
      recentListings,
      recentUsers,
    ] = await Promise.all([
      this.prisma.farmer.count(),
      this.prisma.farmer.count({ where: { isAdmin: false } }),
      this.prisma.product.count(),
      this.prisma.product.count({ where: { status: 'AVAILABLE' } }),
      this.prisma.equipment.count(),
      this.prisma.equipment.count({ where: { availability: 'AVAILABLE' } }),
      this.prisma.transaction.count(),
      this.prisma.transaction.count({ where: { status: 'PENDING' } }),
      this.prisma.transaction.count({ where: { status: 'LOCKED' } }),
      this.prisma.transaction.count({ where: { status: 'COMPLETED' } }),
      this.prisma.transaction.aggregate({ _sum: { totalAmount: true } }),
      this.prisma.transaction.aggregate({ where: { status: 'COMPLETED' }, _sum: { serviceFee: true } }),
      this.prisma.transaction.findMany({
        take: 6,
        orderBy: { createdAt: 'desc' },
        include: {
          product: { select: { crop: true, location: true } },
          farmer: { select: { name: true } },
          buyer: { select: { name: true } },
        },
      }),
      this.prisma.product.findMany({
        take: 6,
        orderBy: { createdAt: 'desc' },
        include: { farmer: { select: { name: true } } },
      }),
      this.prisma.farmer.findMany({
        take: 5,
        orderBy: { createdAt: 'desc' },
        select: { id: true, name: true, location: true, createdAt: true, kycStatus: true },
      }),
    ]);

    return {
      metrics: {
        totalUsers,
        totalFarmers,
        totalListings,
        activeListings,
        totalMachinery,
        availableMachinery,
        totalTransactions,
        pendingTransactions,
        lockedTransactions,
        completedTransactions,
        transactionVolume: totalVolume._sum.totalAmount ?? 0,
        platformRevenue: earnedFees._sum.serviceFee ?? 0,
      },
      recentTransactions,
      recentListings,
      recentUsers,
    };
  }

  async users(adminId: string, q?: string) {
    await this.assertAdmin(adminId);
    const term = q?.trim();
    return this.prisma.farmer.findMany({
      where: term ? {
        OR: [
          { name: { contains: term, mode: 'insensitive' } },
          { email: { contains: term, mode: 'insensitive' } },
          { username: { contains: term, mode: 'insensitive' } },
          { phone: { contains: term } },
          { location: { contains: term, mode: 'insensitive' } },
        ],
      } : {},
      select: {
        id: true, name: true, phone: true, email: true, username: true,
        location: true, isAdmin: true, kycStatus: true, createdAt: true,
      },
      orderBy: { createdAt: 'desc' },
      take: 200,
    });
  }

  async listings(adminId: string, q?: string) {
    await this.assertAdmin(adminId);
    const term = q?.trim();
    return this.prisma.product.findMany({
      where: term ? {
        OR: [
          { crop: { contains: term, mode: 'insensitive' } },
          { location: { contains: term, mode: 'insensitive' } },
          { farmer: { name: { contains: term, mode: 'insensitive' } } },
        ],
      } : {},
      include: { farmer: { select: { id: true, name: true, phone: true, location: true } } },
      orderBy: { createdAt: 'desc' },
      take: 200,
    });
  }

  async machinery(adminId: string, q?: string) {
    await this.assertAdmin(adminId);
    const term = q?.trim();
    return this.prisma.equipment.findMany({
      where: term ? {
        OR: [
          { name: { contains: term, mode: 'insensitive' } },
          { type: { contains: term, mode: 'insensitive' } },
          { location: { contains: term, mode: 'insensitive' } },
          { owner: { name: { contains: term, mode: 'insensitive' } } },
        ],
      } : {},
      include: { owner: { select: { id: true, name: true, phone: true, location: true } } },
      orderBy: { createdAt: 'desc' },
      take: 200,
    });
  }

  async verifications(adminId: string, q?: string) {
    await this.assertAdmin(adminId);
    const term = q?.trim();
    const pending = await this.prisma.farmer.findMany({
      where: {
        kycStatus: 'PENDING',
        ...(term ? { OR: [
          { name: { contains: term, mode: 'insensitive' } },
          { email: { contains: term, mode: 'insensitive' } },
          { phone: { contains: term } },
        ] } : {}),
      },
      select: {
        id: true, name: true, phone: true, email: true, location: true,
        kycStatus: true, kycIdType: true, kycNin: true, kycIdUrl: true,
        kycSubmittedAt: true,
      },
      orderBy: { kycSubmittedAt: 'asc' },
      take: 100,
    });
    return pending.map(({ kycNin, ...farmer }: any) => ({
      ...farmer,
      kycNinLast4: kycNin ? String(kycNin).slice(-4) : null,
    }));
  }

  async transactions(adminId: string, q?: string) {
    await this.assertAdmin(adminId);
    const term = q?.trim();
    return this.prisma.transaction.findMany({
      where: term ? {
        OR: [
          { product: { crop: { contains: term, mode: 'insensitive' } } },
          { farmer: { name: { contains: term, mode: 'insensitive' } } },
          { buyer: { name: { contains: term, mode: 'insensitive' } } },
          { status: { contains: term, mode: 'insensitive' } },
        ],
      } : {},
      include: {
        product: { select: { crop: true, location: true } },
        farmer: { select: { name: true, phone: true } },
        buyer: { select: { name: true, phone: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 200,
    });
  }
}
