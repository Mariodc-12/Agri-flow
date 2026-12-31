import { BadRequestException, ForbiddenException, Injectable, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import * as bcrypt from 'bcryptjs';
import { createHash, randomUUID } from 'crypto';
import { deleteImages } from '../payments/cloudinary';
import { encryptIdNumber, hashIdNumber, idLast4, kycEncryptionConfigured } from '../auth/kyc-crypto';
import { PrismaService } from '../prisma/prisma.service';
import { AuthService, toPublicFarmer } from '../auth/auth.service';
import { NotificationService } from '../notifications/notification.service';
import { SmsService } from '../notifications/sms.service';

const KYC_STATUSES = ['UNVERIFIED', 'PENDING', 'VERIFIED', 'REJECTED'];
const ID_TYPES = ['NIN', 'VOTERS_CARD', 'DRIVERS_LICENCE', 'INTL_PASSPORT'];

@Injectable()
export class FarmerService {
  constructor(
    private prisma: PrismaService,
    private auth: AuthService,
    private notifications: NotificationService,
    private sms: SmsService,
  ) {}

  async findOne(id: string) {
    return toPublicFarmer(await this.prisma.farmer.findUnique({ where: { id } }));
  }

  // Edit profile — name and location only. Phone stays fixed.
  async updateProfile(id: string, data: { name?: string; location?: string }) {
    const farmer = await this.prisma.farmer.findUnique({ where: { id } });
    if (!farmer) throw new NotFoundException('Farmer not found');
    const name = data.name?.trim();
    const location = data.location?.trim();
    if (name !== undefined && name.length < 2) throw new BadRequestException('Enter your full name.');
    if (location !== undefined && !location) throw new BadRequestException('Enter your location.');
    const updated = await this.prisma.farmer.update({
      where: { id },
      data: {
        ...(name !== undefined ? { name } : {}),
        ...(location !== undefined ? { location } : {}),
      },
    });
    return toPublicFarmer(updated);
  }

  // --- Profile picture (public Cloudinary delivery; avatars are not sensitive) ---
  async createAvatarUploadTicket(userId: string) {
    const cloudName = process.env.CLOUDINARY_CLOUD_NAME;
    const apiKey = process.env.CLOUDINARY_API_KEY;
    const apiSecret = process.env.CLOUDINARY_API_SECRET;
    if (!cloudName || !apiKey || !apiSecret) throw new ServiceUnavailableException('Profile pictures are not configured yet.');
    const timestamp = Math.floor(Date.now() / 1000);
    const publicId = `avatars/${userId}/${randomUUID()}`;
    const signature = createHash('sha1')
      .update(`overwrite=false&public_id=${publicId}&timestamp=${timestamp}` + apiSecret)
      .digest('hex');
    return { cloudName, apiKey, timestamp, publicId, overwrite: false, signature };
  }

  async setAvatar(userId: string, publicId: string) {
    const cloudName = process.env.CLOUDINARY_CLOUD_NAME;
    const apiKey = process.env.CLOUDINARY_API_KEY;
    const apiSecret = process.env.CLOUDINARY_API_SECRET;
    if (!cloudName || !apiKey || !apiSecret) throw new ServiceUnavailableException('Profile pictures are not configured yet.');
    publicId = String(publicId ?? '');
    if (!publicId.startsWith(`avatars/${userId}/`) || publicId.length > 200) {
      throw new BadRequestException('That picture does not belong to this account.');
    }
    const response = await fetch(
      `https://api.cloudinary.com/v1_1/${cloudName}/resources/image/upload/${encodeURIComponent(publicId)}`,
      { headers: { Authorization: 'Basic ' + Buffer.from(`${apiKey}:${apiSecret}`).toString('base64') } },
    );
    if (!response.ok) throw new BadRequestException('Upload not found. Please try again.');
    const asset: any = await response.json();
    if (asset.resource_type !== 'image' || asset.type !== 'upload' || !/^(jpe?g|png|webp)$/i.test(String(asset.format)) || Number(asset.bytes) > 8 * 1024 * 1024) {
      throw new BadRequestException('Use a JPG, PNG or WebP picture under 8 MB.');
    }
    const avatarUrl = `https://res.cloudinary.com/${cloudName}/image/upload/c_fill,g_face,w_256,h_256,f_auto,q_auto/${publicId}`;
    const updated = await this.prisma.farmer.update({ where: { id: userId }, data: { avatarUrl } });
    return toPublicFarmer(updated);
  }

  /** Numbers for the seller/buyer dashboard. Identity comes from the JWT. */
  async dashboard(userId: string) {
    const net = (a: { _sum: { totalAmount?: unknown; serviceFee?: unknown } }) =>
      Math.round(Number(a._sum.totalAmount ?? 0) - Number(a._sum.serviceFee ?? 0));
    const sold = (settlementStatus: string) =>
      this.prisma.transaction.aggregate({ where: { farmerId: userId, settlementStatus }, _sum: { totalAmount: true, serviceFee: true } });
    const [activeListings, pendingOffers, awaitingPayment, inDelivery, completed, paidOut, payoutPending, held, ratings, recent, buyingActive, buyingDone, spent] = await Promise.all([
      this.prisma.product.count({ where: { farmerId: userId, status: 'AVAILABLE' } }),
      this.prisma.transaction.count({ where: { farmerId: userId, status: 'PENDING' } }),
      this.prisma.transaction.count({ where: { farmerId: userId, status: 'AWAITING_PAYMENT' } }),
      this.prisma.transaction.count({ where: { farmerId: userId, status: 'LOCKED' } }),
      this.prisma.transaction.count({ where: { farmerId: userId, status: 'COMPLETED' } }),
      sold('PAID_OUT'),
      sold('PAYOUT_PENDING'),
      this.prisma.transaction.aggregate({ where: { farmerId: userId, status: 'LOCKED', paymentStatus: 'PAID' }, _sum: { totalAmount: true, serviceFee: true } }),
      this.prisma.rating.aggregate({ where: { farmerId: userId }, _avg: { stars: true }, _count: { stars: true } }),
      this.prisma.transaction.findMany({
        where: { farmerId: userId, status: 'COMPLETED' },
        orderBy: { createdAt: 'desc' },
        take: 5,
        select: { id: true, totalAmount: true, serviceFee: true, createdAt: true, settlementStatus: true, product: { select: { crop: true } } },
      }),
      this.prisma.transaction.count({ where: { buyerId: userId, status: { in: ['PENDING', 'AWAITING_PAYMENT', 'LOCKED'] } } }),
      this.prisma.transaction.count({ where: { buyerId: userId, status: 'COMPLETED' } }),
      this.prisma.transaction.aggregate({ where: { buyerId: userId, status: { in: ['LOCKED', 'COMPLETED'] }, paymentStatus: 'PAID' }, _sum: { totalAmount: true } }),
    ]);
    return {
      selling: {
        activeListings, pendingOffers, awaitingPayment, inDelivery, completedSales: completed,
        paidOut: net(paidOut), payoutPending: net(payoutPending), heldInEscrow: net(held),
        ratingAvg: ratings._avg.stars ? Math.round(ratings._avg.stars * 10) / 10 : null,
        ratingCount: ratings._count.stars,
        recentSales: recent.map((r) => ({ id: r.id, crop: r.product.crop, amount: Math.round(Number(r.totalAmount) - Number(r.serviceFee)), date: r.createdAt, paidOut: r.settlementStatus === 'PAID_OUT' })),
      },
      buying: { active: buyingActive, completed: buyingDone, totalSpent: Math.round(Number(spent._sum.totalAmount ?? 0)) },
    };
  }

  /** Where AgriFlow sends this user's payout. Identity comes from the JWT, never the body. */
  async setBankDetails(userId: string, body: any) {
    const bankName = String(body?.bankName ?? '').trim();
    const bankAccountName = String(body?.bankAccountName ?? '').trim();
    const bankAccountNumber = String(body?.bankAccountNumber ?? '').replace(/\s+/g, '');
    if (!bankName || bankName.length > 80) throw new BadRequestException('Enter your bank name.');
    if (!bankAccountName || bankAccountName.length > 120) throw new BadRequestException('Enter the account name.');
    if (!/^\d{10}$/.test(bankAccountNumber)) throw new BadRequestException('Account number must be 10 digits.');
    const updated = await this.prisma.farmer.update({
      where: { id: userId },
      data: { bankName, bankAccountName, bankAccountNumber },
    });
    return toPublicFarmer(updated);
  }

  async removeAvatar(userId: string) {
    const updated = await this.prisma.farmer.update({ where: { id: userId }, data: { avatarUrl: null } });
    return toPublicFarmer(updated);
  }

  // Issue a short-lived, single-asset upload signature. The API secret never leaves the server.
  async createKycUploadTicket(userId: string) {
    const user = await this.prisma.farmer.findUnique({ where: { id: userId }, select: { id: true, kycStatus: true, accountType: true } });
    if (!user) throw new NotFoundException('Account not found');
    if (!['FARMER', 'BOTH'].includes(user.accountType || 'FARMER')) {
      throw new ForbiddenException('Identity verification is only required for farmer accounts.');
    }
    if (user.kycStatus === 'VERIFIED') throw new BadRequestException('You are already verified.');
    const cloudName = process.env.CLOUDINARY_CLOUD_NAME;
    const apiKey = process.env.CLOUDINARY_API_KEY;
    const apiSecret = process.env.CLOUDINARY_API_SECRET;
    if (!cloudName || !apiKey || !apiSecret) throw new ServiceUnavailableException('Secure ID uploads are not configured yet.');
    const timestamp = Math.floor(Date.now() / 1000);
    const publicId = `kyc/${userId}/${randomUUID()}`;
    const signedParams = `overwrite=false&public_id=${publicId}&timestamp=${timestamp}&type=authenticated`;
    const signature = createHash('sha1').update(signedParams + apiSecret).digest('hex');
    return { cloudName, apiKey, timestamp, publicId, type: 'authenticated', overwrite: false, signature };
  }

  private async assertAuthenticatedKycAsset(userId: string, publicId: string) {
    const cloudName = process.env.CLOUDINARY_CLOUD_NAME;
    const apiKey = process.env.CLOUDINARY_API_KEY;
    const apiSecret = process.env.CLOUDINARY_API_SECRET;
    if (!cloudName || !apiKey || !apiSecret) throw new ServiceUnavailableException('Secure ID uploads are not configured yet.');
    if (!publicId.startsWith(`kyc/${userId}/`) || publicId.length > 240) {
      throw new BadRequestException('The uploaded ID does not belong to this account.');
    }
    const url = `https://api.cloudinary.com/v1_1/${cloudName}/resources/image/authenticated/${encodeURIComponent(publicId)}`;
    const response = await fetch(url, {
      headers: { Authorization: 'Basic ' + Buffer.from(`${apiKey}:${apiSecret}`).toString('base64') },
    });
    if (!response.ok) throw new BadRequestException('Upload not found. Please upload your ID again.');
    const asset: any = await response.json();
    if (
      asset.type !== 'authenticated' ||
      asset.resource_type !== 'image' ||
      !asset.bytes ||
      Number(asset.bytes) > 10 * 1024 * 1024 ||
      !/^(jpg|jpeg|png|webp)$/i.test(String(asset.format || ''))
    ) {
      throw new BadRequestException('Upload a JPG, PNG or WebP ID image no larger than 10 MB using private authenticated delivery.');
    }
  }

  // --- KYC: farmer side ---
  async submitKyc(userId: string, body: any) {
    const idType = String(body?.idType ?? 'NIN');
    const idNumber = String(body?.idNumber ?? '').replace(/\s+/g, '');
    const idPublicId = String(body?.idPublicId ?? '');
    if (!ID_TYPES.includes(idType)) throw new BadRequestException('Choose a valid ID type.');
    if (idType === 'NIN' && !/^\d{11}$/.test(idNumber)) {
      throw new BadRequestException('A NIN is exactly 11 digits.');
    }
    if (idNumber.length < 6 || idNumber.length > 30) throw new BadRequestException('Enter your ID number.');
    if (!idPublicId) throw new BadRequestException('Upload a photo of your ID.');
    const user = await this.prisma.farmer.findUnique({ where: { id: userId } });
    if (!user) throw new NotFoundException('Account not found');
    if (!['FARMER', 'BOTH'].includes(user.accountType || 'FARMER')) {
      throw new ForbiddenException('Identity verification is only required for farmer accounts.');
    }
    if (user.kycStatus === 'VERIFIED') throw new BadRequestException('You are already verified.');
    if (!kycEncryptionConfigured()) {
      throw new ServiceUnavailableException('Secure ID storage is not configured yet. Please try again later.');
    }
    const idHash = hashIdNumber(idNumber);
    const duplicate = await this.prisma.farmer.findFirst({
      where: { kycNinHash: idHash, id: { not: userId }, kycStatus: { in: ['PENDING', 'VERIFIED'] } },
      select: { id: true },
    });
    if (duplicate) throw new BadRequestException('This ID number is already linked to another AgriFlow account.');
    await this.assertAuthenticatedKycAsset(userId, idPublicId);

    // Only if the status is still the one read above: an admin may have decided in the meantime.
    const claimed = await this.prisma.farmer.updateMany({
      where: { id: userId, kycStatus: user.kycStatus },
      data: {
        kycStatus: 'PENDING',
        kycIdType: idType,
        kycNin: encryptIdNumber(idNumber),
        kycNinLast4: idNumber.slice(-4),
        kycNinHash: idHash,
        kycIdUrl: null,
        kycIdPublicId: idPublicId,
        kycNote: null,
        kycSubmittedAt: new Date(),
      },
    }).catch((e: any) => {
      if (e?.code === 'P2002') throw new BadRequestException('This ID number is already linked to another AgriFlow account.');
      throw e;
    });
    if (claimed.count !== 1) throw new BadRequestException('Your verification status just changed. Refresh and try again.');
    const updated = await this.prisma.farmer.findUnique({ where: { id: userId } });
    return toPublicFarmer(updated!);
  }

  // --- KYC: admin side ---
  async adminList(adminId: string, status?: string, q?: string) {
    await this.auth.requireAdmin(adminId);
    const where: any = {};
    if (status && KYC_STATUSES.includes(status)) where.kycStatus = status;
    const term = q?.trim();
    if (term) {
      where.OR = [
        { name: { contains: term, mode: 'insensitive' } },
        { phone: { contains: term } },
        { email: { contains: term, mode: 'insensitive' } },
        { username: { contains: term, mode: 'insensitive' } },
      ];
    }
    const rows = await this.prisma.farmer.findMany({
      where,
      orderBy: [{ kycSubmittedAt: { sort: 'desc', nulls: 'last' } }, { createdAt: 'desc' }],
      take: 200,
    });
    // Admins may see the ID number and photo for review; never the password hash.
    return rows.map((f: any) => {
      const { passwordHash, kycIdUrl, kycIdPublicId, kycNin, kycNinHash, ...rest } = f;
      return { ...rest, kycNinLast4: idLast4(f), hasKycDocument: !!(kycIdPublicId || kycIdUrl) };
    });
  }

  private async setStatus(adminId: string, farmerId: string, status: string, note?: string) {
    await this.auth.requireAdmin(adminId);
    const farmer = await this.prisma.farmer.findUnique({ where: { id: farmerId } });
    if (!farmer) throw new NotFoundException('Farmer not found');
    if (status === 'VERIFIED') {
      if (!farmer.kycIdPublicId) {
        throw new BadRequestException('An authenticated identity document must be available before verification.');
      }
      await this.assertAuthenticatedKycAsset(farmerId, farmer.kycIdPublicId);
    }
    if (farmer.id === adminId && status !== 'VERIFIED') {
      throw new ForbiddenException('You cannot change your own verification.');
    }
    // Approve/reject only real, pending submissions that include an ID image.
    if ((status === 'VERIFIED' || status === 'REJECTED') &&
        !(farmer.kycStatus === 'PENDING' && (farmer.kycIdPublicId || farmer.kycIdUrl))) {
      throw new BadRequestException('This farmer has no pending ID submission to review.');
    }
    if (status === 'REJECTED' && !note?.trim()) {
      throw new BadRequestException('Give a reason so the farmer knows what to fix.');
    }
    if (status === 'UNVERIFIED' && farmer.kycStatus !== 'VERIFIED') {
      throw new BadRequestException('Only verified farmers can be unverified.');
    }
    const verified = status === 'VERIFIED';
    const updated = await this.prisma.$transaction(async (tx) => {
      // Decide only on the submission that was reviewed, not on one sent since.
      const claimed = await tx.farmer.updateMany({
        where: { id: farmerId, kycStatus: farmer.kycStatus, kycIdPublicId: farmer.kycIdPublicId },
        data: {
          kycStatus: status,
          kycNote: note?.trim() || null,
          verifiedAt: verified ? new Date() : null,
          verifiedBy: verified ? adminId : null,
        },
      });
      if (claimed.count !== 1) throw new BadRequestException('This submission changed while you were reviewing it. Refresh and check again.');
      const changed = (await tx.farmer.findUnique({ where: { id: farmerId } }))!;
      await tx.adminAuditLog.create({
        data: {
          adminId,
          action: 'KYC_' + status,
          entity: 'Farmer',
          entityId: farmerId,
          metadata: { note: note?.trim() || null },
        },
      });
      return changed;
    });

    const messages: Record<string, [string, string]> = {
      VERIFIED: ['KYC_VERIFIED', 'Your AgriFlow account is verified. You can now post listings.'],
      UNVERIFIED: ['KYC_UNVERIFIED', 'Your AgriFlow verification was removed. Please resubmit your ID to post listings.'],
      REJECTED: [
        'KYC_REJECTED',
        `Your ID verification was not approved${note ? `: ${note.trim()}` : '.'} Please resubmit a clear photo.`,
      ],
    };
    const m = messages[status];
    if (m) {
      await this.notifications.create(farmerId, m[1], m[0]);
      await this.sms.sendSms(farmer.phone, `AgriFlow: ${m[1]}`);
    }
    return toPublicFarmer(updated);
  }

  verify(adminId: string, farmerId: string) {
    return this.setStatus(adminId, farmerId, 'VERIFIED');
  }
  unverify(adminId: string, farmerId: string) {
    return this.setStatus(adminId, farmerId, 'UNVERIFIED');
  }
  /**
   * Self-service account deletion (required by app stores and privacy law). Needs the password.
   * Refused while money or a rental is still in flight. Deal records must be kept for accounting,
   * so the account is anonymised: personal details, ID data, bank details, photos and listings go;
   * the other party's deal history stays but shows "Deleted user".
   */
  async deleteOwnAccount(userId: string, password: unknown) {
    const me = await this.prisma.farmer.findUnique({ where: { id: userId } });
    if (!me) throw new NotFoundException('Account not found.');
    if (me.isAdmin) throw new ForbiddenException('Administrator accounts cannot be deleted here.');
    const pw = String(password ?? '');
    if (!me.passwordHash || !pw || !(await bcrypt.compare(pw, me.passwordHash))) {
      throw new ForbiddenException('Your password is not correct.');
    }
    const mine = [{ farmerId: userId }, { buyerId: userId }];
    const moneyBusy = ['PAYOUT_PENDING', 'PAYOUT_PROCESSING', 'PAYOUT_FAILED', 'REFUND_PENDING', 'REFUND_PROCESSING'];
    const openDeals = await this.prisma.transaction.count({
      where: {
        OR: mine,
        AND: [{ OR: [
          { status: { notIn: ['COMPLETED', 'REJECTED', 'CANCELLED', 'EXPIRED'] } },
          { settlementStatus: { in: moneyBusy } },
          { disputeStatus: 'OPEN' },
        ] }],
      },
    });
    const openRentals = await this.prisma.equipmentBooking.count({
      where: {
        OR: [{ renterId: userId }, { ownerId: userId }],
        AND: [{ OR: [
          { status: { in: ['REQUESTED', 'APPROVED'] }, endDate: { gte: new Date() } },
          { settlementStatus: { in: moneyBusy } },
          { disputeStatus: 'OPEN' },
          { paymentStatus: 'PENDING_CONFIRMATION' },
        ] }],
      },
    });
    if (openDeals > 0 || openRentals > 0) {
      throw new BadRequestException('You still have a deal or rental in progress, or a payout or refund being processed. Finish or cancel it first, then delete your account.');
    }
    const [products, machines] = await Promise.all([
      this.prisma.product.findMany({ where: { farmerId: userId }, select: { images: true } }),
      this.prisma.equipment.findMany({ where: { ownerId: userId }, select: { images: true } }),
    ]);
    const photos = [me.avatarUrl, ...products.flatMap((x) => x.images), ...machines.flatMap((x) => x.images)];
    await this.prisma.$transaction(async (tx) => {
      await tx.notification.deleteMany({ where: { farmerId: userId } });
      await tx.passwordResetToken.deleteMany({ where: { farmerId: userId } });
      await tx.phoneVerification.deleteMany({ where: { phone: me.phone } });
      await tx.priceAlert.deleteMany({ where: { userId } });
      await tx.buyRequest.updateMany({ where: { buyerId: userId, status: 'OPEN' }, data: { status: 'CLOSED' } });
      await tx.product.updateMany({ where: { farmerId: userId }, data: { status: 'REMOVED', images: [] } });
      await tx.equipment.updateMany({ where: { ownerId: userId }, data: { availability: 'UNAVAILABLE', images: [] } });
      await tx.farmer.update({
        where: { id: userId },
        data: {
          name: 'Deleted user', phone: 'deleted-' + userId, location: '', email: null, username: null,
          bankName: null, bankAccountNumber: null, bankAccountName: null, passwordHash: null,
          kycStatus: 'UNVERIFIED', kycIdType: null, kycNin: null, kycNinLast4: null, kycNinHash: null,
          kycIdUrl: null, kycIdPublicId: null, kycNote: null, avatarUrl: null, phoneVerifiedAt: null,
          isSuspended: true, suspendedAt: new Date(), suspensionReason: 'Account deleted by the user',
          tokenVersion: { increment: 1 },
        },
      });
      // The buyer record is a copy of the name and phone that other people's deal screens read.
      await tx.buyer.updateMany({ where: { id: userId }, data: { name: 'Deleted user', phone: 'deleted-' + userId } });
      await tx.adminAuditLog.create({
        data: { adminId: 'SELF', action: 'ACCOUNT_SELF_DELETED', entity: 'Farmer', entityId: userId, metadata: {} },
      });
    });
    void deleteImages(photos);
    return { deleted: true };
  }

  /** Admin vouches for a farmer without an ID submission (e.g. known in person). Reason is mandatory and audited. */
  async manualVerify(adminId: string, farmerId: string, reason?: string) {
    await this.auth.requireAdmin(adminId);
    const why = String(reason ?? '').trim().slice(0, 300);
    if (why.length < 3) throw new BadRequestException('Give a short reason, for the audit log.');
    const farmer = await this.prisma.farmer.findUnique({ where: { id: farmerId } });
    if (!farmer) throw new NotFoundException('Farmer not found');
    if (farmer.isAdmin) throw new ForbiddenException('Administrator accounts do not need verification.');
    if (farmer.kycStatus === 'VERIFIED') throw new BadRequestException('This account is already verified.');
    const updated = await this.prisma.$transaction(async (tx) => {
      const changed = await tx.farmer.update({
        where: { id: farmerId },
        data: { kycStatus: 'VERIFIED', kycNote: 'Verified manually by AgriFlow: ' + why, verifiedAt: new Date(), verifiedBy: adminId },
      });
      await tx.adminAuditLog.create({
        data: { adminId, action: 'KYC_MANUAL_VERIFIED', entity: 'Farmer', entityId: farmerId, metadata: { reason: why, previousStatus: farmer.kycStatus } },
      });
      return changed;
    });
    const msg = 'Your AgriFlow account is verified. You can now post listings.';
    await this.notifications.create(farmerId, msg, 'KYC_VERIFIED');
    await this.sms.sendSms(farmer.phone, `AgriFlow: ${msg}`);
    return toPublicFarmer(updated);
  }
  reject(adminId: string, farmerId: string, note?: string) {
    return this.setStatus(adminId, farmerId, 'REJECTED', note);
  }
}
