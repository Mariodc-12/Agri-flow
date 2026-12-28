import { ForbiddenException, Injectable, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { createHash } from 'crypto';
import { idLast4 } from '../auth/kyc-crypto';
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
      this.prisma.farmer.count({ where: { isAdmin: false, accountType: { in: ['FARMER', 'BOTH'] } } }),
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
        select: { id: true, name: true, location: true, createdAt: true, kycStatus: true, accountType: true },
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
        location: true, accountType: true, isAdmin: true, isSuspended: true, suspensionReason: true, kycStatus: true, createdAt: true,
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
        kycStatus: true, kycIdType: true, kycNin: true, kycNinLast4: true, kycIdPublicId: true,
        kycSubmittedAt: true,
      },
      orderBy: { kycSubmittedAt: 'asc' },
      take: 100,
    });
    return pending.map(({ kycNin, kycNinLast4, kycIdPublicId, ...farmer }: any) => ({
      ...farmer,
      documentAvailable: !!kycIdPublicId,
      kycNinLast4: idLast4({ kycNin, kycNinLast4 }),
    }));
  }


  /**
   * Streams an authenticated KYC image only after checking the caller's admin
   * role. The Cloudinary signed URL is never returned to the browser.
   */
  async getKycDocument(adminId: string, farmerId: string) {
    await this.assertAdmin(adminId);
    const farmer = await this.prisma.farmer.findUnique({
      where: { id: farmerId },
      select: { kycIdPublicId: true },
    });
    if (!farmer?.kycIdPublicId) throw new NotFoundException('No identity document is available for this account.');

    const cloudName = process.env.CLOUDINARY_CLOUD_NAME;
    const apiKey = process.env.CLOUDINARY_API_KEY;
    const apiSecret = process.env.CLOUDINARY_API_SECRET;
    if (!cloudName || !apiKey || !apiSecret) {
      throw new ServiceUnavailableException('Secure identity document delivery is not configured.');
    }

    const publicId = farmer.kycIdPublicId;
    if (!publicId.startsWith(`kyc/${farmerId}/`) || publicId.length > 240) {
      throw new ForbiddenException('The identity document reference is invalid.');
    }

    const metadataUrl = `https://api.cloudinary.com/v1_1/${cloudName}/resources/image/authenticated/${encodeURIComponent(publicId)}`;
    const metadataResponse = await fetch(metadataUrl, {
      headers: { Authorization: 'Basic ' + Buffer.from(`${apiKey}:${apiSecret}`).toString('base64') },
    });
    if (metadataResponse.status === 404) throw new NotFoundException('The identity document is no longer available.');
    if (!metadataResponse.ok) throw new ServiceUnavailableException('Could not verify the identity document with Cloudinary.');

    const asset: any = await metadataResponse.json();
    const version = Number(asset.version);
    const format = String(asset.format || '').toLowerCase();
    if (
      asset.type !== 'authenticated' ||
      asset.resource_type !== 'image' ||
      !Number.isSafeInteger(version) ||
      version <= 0 ||
      !/^(jpg|jpeg|png|webp)$/i.test(format) ||
      Number(asset.bytes) > 10 * 1024 * 1024
    ) {
      throw new ForbiddenException('The identity document is not a supported private image.');
    }

    const assetPath = `v${version}/${publicId.split('/').map(encodeURIComponent).join('/') }.${format}`;
    const signature = createHash('sha1')
      .update(assetPath + apiSecret)
      .digest('base64')
      .split('+').join('-')
      .split('/').join('_')
      .replace(/=+$/g, '')
      .slice(0, 8);
    const deliveryUrl = `https://res.cloudinary.com/${cloudName}/image/authenticated/s--${signature}--/${assetPath}`;
    const imageResponse = await fetch(deliveryUrl, { redirect: 'error' });
    if (!imageResponse.ok) throw new ServiceUnavailableException('Cloudinary could not deliver the private identity image.');

    const contentType = imageResponse.headers.get('content-type') || '';
    if (!contentType.startsWith('image/')) {
      throw new ServiceUnavailableException('Cloudinary returned an invalid identity document.');
    }
    const buffer = Buffer.from(await imageResponse.arrayBuffer());
    if (!buffer.length || buffer.length > 10 * 1024 * 1024) {
      throw new ServiceUnavailableException('The identity document has an invalid file size.');
    }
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
