import { deleteImages } from '../payments/cloudinary';
import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import * as bcrypt from 'bcryptjs';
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

  /** Admin edits another account's details (and can set a new password). */
  async updateUser(adminId: string, userId: string, body: any) {
    await this.assertAdmin(adminId);
    const target = await this.prisma.farmer.findUnique({ where: { id: userId } });
    if (!target) throw new NotFoundException('Account not found.');
    if (target.isAdmin && adminId !== userId) {
      throw new ForbiddenException('Another administrator account cannot be edited here.');
    }
    const data: Record<string, any> = {};
    const changed: string[] = [];
    if (body?.name !== undefined) {
      const name = String(body.name).trim();
      if (name.length < 2 || name.length > 100) throw new BadRequestException('Name must be 2 to 100 characters.');
      data.name = name; changed.push('name');
    }
    if (body?.location !== undefined) {
      const location = String(body.location).trim();
      if (!location || location.length > 120) throw new BadRequestException('Enter a location.');
      data.location = location; changed.push('location');
    }
    if (body?.phone !== undefined) {
      const phone = String(body.phone).replace(/\s+/g, '');
      if (!/^\+?\d{10,15}$/.test(phone)) throw new BadRequestException('Enter a valid phone number.');
      data.phone = phone; changed.push('phone');
    }
    if (body?.email !== undefined) {
      const email = String(body.email).trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) throw new BadRequestException('Enter a valid email address.');
      data.email = email; changed.push('email');
    }
    if (body?.username !== undefined) {
      const username = String(body.username).trim().toLowerCase();
      if (!/^[a-z0-9_.]{3,30}$/.test(username)) throw new BadRequestException('Username must be 3-30 characters: letters, numbers, dots or underscores.');
      data.username = username; changed.push('username');
    }
    if (body?.accountType !== undefined) {
      const accountType = String(body.accountType).toUpperCase();
      if (!['BUYER', 'FARMER', 'BOTH'].includes(accountType)) throw new BadRequestException('Account type must be BUYER, FARMER or BOTH.');
      data.accountType = accountType; changed.push('accountType');
    }
    if (body?.newPassword !== undefined && String(body.newPassword) !== '') {
      const pw = String(body.newPassword);
      if (pw.length < 8) throw new BadRequestException('Password must be at least 8 characters.');
      data.passwordHash = await bcrypt.hash(pw, 10);
      data.tokenVersion = { increment: 1 }; // signs the person out everywhere
      changed.push('password');
    }
    if (!changed.length) throw new BadRequestException('Nothing to change.');

    try {
      const updated = await this.prisma.$transaction(async (tx) => {
        const user = await tx.farmer.update({
          where: { id: userId },
          data,
          select: { id: true, name: true, phone: true, email: true, username: true, location: true, accountType: true, isAdmin: true, isSuspended: true, suspensionReason: true, kycStatus: true, createdAt: true },
        });
        if (data.name !== undefined || data.phone !== undefined) {
          await tx.buyer.updateMany({ where: { id: userId }, data: { ...(data.name !== undefined ? { name: data.name } : {}), ...(data.phone !== undefined ? { phone: data.phone } : {}) } });
        }
        await tx.adminAuditLog.create({
          data: { adminId, action: 'USER_EDITED', entity: 'Farmer', entityId: userId, metadata: { fields: changed } },
        });
        return user;
      });
      return updated;
    } catch (e: any) {
      if (e?.code === 'P2002') throw new ConflictException('That email, username or phone number is already used by another account.');
      throw e;
    }
  }

  /**
   * Permanently removes an account that never took part in a deal. Accounts with deal history
   * cannot be deleted (money and ratings depend on them); suspend those instead.
   */
  async deleteUser(adminId: string, userId: string) {
    await this.assertAdmin(adminId);
    if (adminId === userId) throw new ForbiddenException('You cannot delete your own administrator account.');
    const target = await this.prisma.farmer.findUnique({ where: { id: userId } });
    if (!target) throw new NotFoundException('Account not found.');
    if (target.isAdmin) throw new ForbiddenException('Administrator accounts cannot be deleted here.');
    const deals = await this.prisma.transaction.count({ where: { OR: [{ farmerId: userId }, { buyerId: userId }] } });
    if (deals > 0) {
      throw new BadRequestException('This account has deal history, so it cannot be deleted. Suspend it instead.');
    }
    const [products, machines] = await Promise.all([
      this.prisma.product.findMany({ where: { farmerId: userId }, select: { id: true, images: true } }),
      this.prisma.equipment.findMany({ where: { ownerId: userId }, select: { id: true, images: true } }),
    ]);
    // Bookings can hold money, payouts or refunds, so they are kept just like deals.
    const bookings = await this.prisma.equipmentBooking.count({
      where: { OR: [{ renterId: userId }, { ownerId: userId }, { equipmentId: { in: machines.map((m) => m.id) } }] },
    });
    if (bookings > 0) {
      throw new BadRequestException('This account has rental history, so it cannot be deleted. Suspend it instead.');
    }
    const photos = [target.avatarUrl, ...products.flatMap((x) => x.images), ...machines.flatMap((x) => x.images)];
    await this.prisma.$transaction(async (tx) => {
      await tx.notification.deleteMany({ where: { farmerId: userId } });
      await tx.passwordResetToken.deleteMany({ where: { farmerId: userId } });
      await tx.priceAlert.deleteMany({ where: { userId } });
      await tx.buyRequestReply.deleteMany({ where: { farmerId: userId } });
      await tx.buyRequestReply.updateMany({ where: { productId: { in: products.map((p) => p.id) } }, data: { productId: null } });
      await tx.buyRequest.deleteMany({ where: { buyerId: userId } });
      await tx.supportTicket.updateMany({ where: { userId }, data: { userId: null } });
      await tx.product.deleteMany({ where: { farmerId: userId } });
      await tx.equipment.deleteMany({ where: { ownerId: userId } });
      await tx.buyer.deleteMany({ where: { id: userId } });
      await tx.phoneVerification.deleteMany({ where: { phone: target.phone } });
      await tx.farmer.delete({ where: { id: userId } });
      await tx.adminAuditLog.create({
        data: {
          adminId, action: 'USER_DELETED', entity: 'Farmer', entityId: userId,
          metadata: { name: target.name, phone: target.phone, email: target.email, username: target.username },
        },
      });
    });
    void deleteImages(photos);
    return { deleted: true };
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
      const claimed = await tx.product.updateMany({ where: { id: productId, status: 'AVAILABLE' }, data: { status: 'REMOVED' } });
      if (claimed.count !== 1) throw new ForbiddenException('This listing just changed. Refresh and try again.');
      await tx.transaction.updateMany({ where: { productId, status: 'PENDING' }, data: { status: 'REJECTED' } });
      const listing = await tx.product.findUnique({ where: { id: productId } });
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
