import { BadRequestException, ForbiddenException, Injectable, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { createHash } from 'crypto';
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
      this.prisma.transaction.aggregate({ where: { status: 'COMPLETED', paymentStatus: 'PAID' }, _sum: { serviceFee: true } }),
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
        location: true, isAdmin: true, isSuspended: true, suspensionReason: true, kycStatus: true, createdAt: true,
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
        kycStatus: true, kycIdType: true, kycNin: true,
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


  /**
   * Streams the farmer's ID image to an administrator through the API. The
   * Cloudinary signature never leaves the server and the asset is never
   * publicly addressable. Every view is written to the audit log.
   */
  async verificationDocument(adminId: string, farmerId: string) {
    await this.assertAdmin(adminId);
    const farmer = await this.prisma.farmer.findUnique({
      where: { id: farmerId },
      select: { kycStatus: true, kycIdPublicId: true, kycIdUrl: true },
    });
    if (!farmer || !(farmer.kycIdPublicId || farmer.kycIdUrl)) throw new NotFoundException('No ID document on file.');

    let source: string;
    if (farmer.kycIdPublicId) {
      const cloud = process.env.CLOUDINARY_CLOUD_NAME;
      const secret = process.env.CLOUDINARY_API_SECRET;
      if (!cloud || !secret) throw new ServiceUnavailableException('Secure ID viewing is not configured.');
      const sig = createHash('sha1').update(farmer.kycIdPublicId + secret).digest('base64')
        .replace(/\+/g, '-').replace(/\//g, '_').slice(0, 8);
      source = `https://res.cloudinary.com/${cloud}/image/authenticated/s--${sig}--/${farmer.kycIdPublicId}`;
    } else if (farmer.kycIdUrl!.startsWith('https://res.cloudinary.com/')) {
      source = farmer.kycIdUrl!; // legacy submission
    } else {
      throw new BadRequestException('This ID document cannot be displayed.');
    }

    const upstream = await fetch(source);
    if (!upstream.ok) throw new NotFoundException('The ID image could not be retrieved.');
    const contentType = upstream.headers.get('content-type') || 'image/jpeg';
    if (!contentType.startsWith('image/')) throw new BadRequestException('Unexpected document type.');
    const buffer = Buffer.from(await upstream.arrayBuffer());

    await this.prisma.adminAuditLog.create({
      data: { adminId, action: 'KYC_DOCUMENT_VIEWED', entity: 'Farmer', entityId: farmerId },
    });
    return { buffer, contentType };
  }

  async suspendUser(adminId: string, userId: string, reason?: string) {
    await this.assertAdmin(adminId);
    if (adminId === userId) throw new ForbiddenException('You cannot suspend your own administrator account.');
    const target = await this.prisma.farmer.findUnique({ where: { id: userId } });
    if (!target) throw new NotFoundException('Account not found.');
    if (target.isAdmin) throw new ForbiddenException('Administrator accounts cannot be suspended through this action.');
    const note = String(reason ?? '').trim().slice(0, 500);
    const updated = await this.prisma.$transaction(async (tx) => {
      const user = await tx.farmer.update({
        where: { id: userId },
        data: { isSuspended: true, suspendedAt: new Date(), suspensionReason: note || 'Suspended by AgriFlow administrator.' },
        select: { id: true, name: true, email: true, isSuspended: true, suspendedAt: true, suspensionReason: true },
      });
      await tx.adminAuditLog.create({
        data: { adminId, action: 'USER_SUSPENDED', entity: 'Farmer', entityId: userId, metadata: { reason: note || null } },
      });
      return user;
    });
    return updated;
  }

  async reinstateUser(adminId: string, userId: string) {
    await this.assertAdmin(adminId);
    const target = await this.prisma.farmer.findUnique({ where: { id: userId } });
    if (!target) throw new NotFoundException('Account not found.');
    const updated = await this.prisma.$transaction(async (tx) => {
      const user = await tx.farmer.update({
        where: { id: userId },
        data: { isSuspended: false, suspendedAt: null, suspensionReason: null },
        select: { id: true, name: true, email: true, isSuspended: true },
      });
      await tx.adminAuditLog.create({
        data: { adminId, action: 'USER_REINSTATED', entity: 'Farmer', entityId: userId },
      });
      return user;
    });
    return updated;
  }

  async removeListing(adminId: string, productId: string, reason?: string) {
    await this.assertAdmin(adminId);
    const product = await this.prisma.product.findUnique({ where: { id: productId } });
    if (!product) throw new NotFoundException('Listing not found.');
    if (product.status === 'REMOVED') return { id: productId, status: 'REMOVED' };
    if (product.status !== 'AVAILABLE') {
      throw new ForbiddenException('Only available listings can be removed. Deals already in progress are preserved.');
    }
    const updated = await this.prisma.$transaction(async (tx) => {
      const listing = await tx.product.update({
        where: { id: productId },
        data: { status: 'REMOVED' },
      });
      await tx.adminAuditLog.create({
        data: {
          adminId, action: 'LISTING_REMOVED', entity: 'Product', entityId: productId,
          metadata: { reason: String(reason ?? '').trim().slice(0, 500) || null },
        },
      });
      return listing;
    });
    return updated;
  }

  async auditLogs(adminId: string, limit = 100) {
    await this.assertAdmin(adminId);
    const take = Math.min(Math.max(Number(limit) || 100, 1), 200);
    return this.prisma.adminAuditLog.findMany({ take, orderBy: { createdAt: 'desc' } });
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
