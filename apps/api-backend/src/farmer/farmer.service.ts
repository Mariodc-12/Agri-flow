import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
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

  // --- KYC: farmer side ---
  async submitKyc(userId: string, body: any) {
    const idType = String(body?.idType ?? 'NIN');
    const idNumber = String(body?.idNumber ?? '').replace(/\s+/g, '');
    const idUrl = String(body?.idUrl ?? '');
    if (!ID_TYPES.includes(idType)) throw new BadRequestException('Choose a valid ID type.');
    if (idType === 'NIN' && !/^\d{11}$/.test(idNumber)) {
      throw new BadRequestException('A NIN is exactly 11 digits.');
    }
    if (idNumber.length < 6 || idNumber.length > 30) throw new BadRequestException('Enter your ID number.');
    if (!/^https:\/\/res\.cloudinary\.com\//.test(idUrl)) {
      throw new BadRequestException('Upload a photo of your ID.');
    }
    const user = await this.prisma.farmer.findUnique({ where: { id: userId } });
    if (!user) throw new NotFoundException('Farmer not found');
    if (user.kycStatus === 'VERIFIED') throw new BadRequestException('You are already verified.');

    const updated = await this.prisma.farmer.update({
      where: { id: userId },
      data: {
        kycStatus: 'PENDING',
        kycIdType: idType,
        kycNin: idNumber,
        kycIdUrl: idUrl,
        kycNote: null,
        kycSubmittedAt: new Date(),
      },
    });
    return toPublicFarmer(updated);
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
      const { passwordHash, ...rest } = f;
      return rest;
    });
  }

  private async setStatus(adminId: string, farmerId: string, status: string, note?: string) {
    await this.auth.requireAdmin(adminId);
    const farmer = await this.prisma.farmer.findUnique({ where: { id: farmerId } });
    if (!farmer) throw new NotFoundException('Farmer not found');
    if (farmer.id === adminId && status !== 'VERIFIED') {
      throw new ForbiddenException('You cannot change your own verification.');
    }
    const verified = status === 'VERIFIED';
    const updated = await this.prisma.$transaction(async (tx) => {
      const changed = await tx.farmer.update({
        where: { id: farmerId },
        data: {
          kycStatus: status,
          kycNote: note?.trim() || null,
          verifiedAt: verified ? new Date() : null,
          verifiedBy: verified ? adminId : null,
        },
      });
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
    const { passwordHash, ...rest } = updated as any;
    return rest;
  }

  verify(adminId: string, farmerId: string) {
    return this.setStatus(adminId, farmerId, 'VERIFIED');
  }
  unverify(adminId: string, farmerId: string) {
    return this.setStatus(adminId, farmerId, 'UNVERIFIED');
  }
  reject(adminId: string, farmerId: string, note?: string) {
    return this.setStatus(adminId, farmerId, 'REJECTED', note);
  }
}
