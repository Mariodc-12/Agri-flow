import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import * as bcrypt from 'bcryptjs';
import { createHash, randomBytes } from 'crypto';
import { PrismaService } from '../prisma/prisma.service';
import { signToken } from './jwt.util';
import { PhoneVerificationService } from './phone-verification.service';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const USERNAME_RE = /^[a-z0-9_.]{3,30}$/;
import { idLast4 } from './kyc-crypto';
const PHONE_RE = /^\+?\d{10,15}$/;
// Used so that unknown users cost the same time as wrong passwords.
const DUMMY_HASH = bcrypt.hashSync('not-a-real-password', 10);

/** Everything the app may see about a farmer — never the password hash or ID number. */
export function toPublicFarmer(f: any) {
  if (!f) return f;
  const { passwordHash, kycNin, kycNinHash, kycIdUrl, kycIdPublicId, ...rest } = f;
  return { ...rest, hasPassword: !!passwordHash, kycNinLast4: idLast4(f) };
}

@Injectable()
export class AuthService {
  constructor(private prisma: PrismaService, private phoneVerification: PhoneVerificationService) {}

  async requireAdmin(userId: string) {
    const user = await this.prisma.farmer.findUnique({ where: { id: userId } });
    if (!user || !user.isAdmin) throw new ForbiddenException('Admin access required.');
    return user;
  }

  async register(body: any) {
    const name = String(body?.name ?? '').trim();
    const location = String(body?.location ?? '').trim();
    const phone = String(body?.phone ?? '').replace(/\s+/g, '');
    const email = String(body?.email ?? '').trim().toLowerCase();
    const username = String(body?.username ?? '').trim().toLowerCase();
    const password = String(body?.password ?? '');
    const accountType = String(body?.accountType ?? 'BOTH').toUpperCase();

    if (name.length < 2) throw new BadRequestException('Enter your full name.');
    if (!['BUYER', 'FARMER', 'BOTH'].includes(accountType)) {
      throw new BadRequestException('Choose whether you are joining as a buyer, farmer or both.');
    }
    if (!location) throw new BadRequestException('Enter your farm location.');
    if (!PHONE_RE.test(phone)) throw new BadRequestException('Enter a valid phone number.');
    if (!EMAIL_RE.test(email)) throw new BadRequestException('Enter a valid email address.');
    if (!USERNAME_RE.test(username)) {
      throw new BadRequestException('Username must be 3-30 characters: letters, numbers, dots or underscores.');
    }
    if (password.length < 8) throw new BadRequestException('Password must be at least 8 characters.');

    const phoneVerified = await this.phoneVerification.consumeIfRequired(phone, body?.phoneCode);
    const passwordHash = await bcrypt.hash(password, 10);

    // One-time upgrade for accounts created before passwords existed:
    // a non-admin account with this phone and no password can claim it.
    const legacy = await this.prisma.farmer.findUnique({ where: { phone } });
    try {
      if (legacy) {
        if (legacy.passwordHash || legacy.isAdmin) {
          throw new ConflictException('This phone number is already registered. Please log in.');
        }
        // Legacy account takeover is never allowed through the normal optional-verification path.
        if (!phoneVerified) {
          throw new ForbiddenException('Verify this phone number with the SMS code before claiming an existing AgriFlow account.');
        }
        const claimed = await this.prisma.farmer.updateMany({
          where: { id: legacy.id, passwordHash: null, isAdmin: false },
          data: { name, location, email, username, passwordHash, accountType, phoneVerifiedAt: new Date() },
        });
        if (claimed.count !== 1) throw new ConflictException('This legacy account has already been claimed. Please log in.');
        const upgraded = await this.prisma.farmer.findUnique({ where: { id: legacy.id } });
        if (!upgraded) throw new ConflictException('This account could not be claimed. Please contact support.');
        return { token: signToken(upgraded.id, upgraded.tokenVersion), user: toPublicFarmer(upgraded) };
      }
      const created = await this.prisma.farmer.create({
        data: { name, location, phone, email, username, passwordHash, accountType, ...(phoneVerified ? { phoneVerifiedAt: new Date() } : {}) },
      });
      return { token: signToken(created.id, created.tokenVersion), user: toPublicFarmer(created) };
    } catch (e: any) {
      if (e?.code === 'P2002') {
        throw new ConflictException('That email, username or phone number is already in use.');
      }
      throw e;
    }
  }

  async login(body: any) {
    const identifier = String(body?.identifier ?? '').trim().toLowerCase();
    const password = String(body?.password ?? '');
    if (!identifier || !password) throw new BadRequestException('Enter your email or username and password.');

    const user = await this.prisma.farmer.findFirst({
      where: { OR: [{ email: identifier }, { username: identifier }] },
    });
    const ok = await bcrypt.compare(password, user?.passwordHash ?? DUMMY_HASH);
    if (!user || !user.passwordHash || !ok || user.isSuspended) {
      throw new UnauthorizedException('Incorrect email/username or password.');
    }
    return { token: signToken(user.id, user.tokenVersion), user: toPublicFarmer(user) };
  }

  async loginAdmin(body: any) {
    const identifier = String(body?.identifier ?? '').trim().toLowerCase();
    const password = String(body?.password ?? '');
    if (!identifier || !password) throw new BadRequestException('Enter your admin email or username and password.');

    const user = await this.prisma.farmer.findFirst({
      where: { OR: [{ email: identifier }, { username: identifier }] },
    });
    const ok = await bcrypt.compare(password, user?.passwordHash ?? DUMMY_HASH);
    if (!user || !user.passwordHash || !ok || !user.isAdmin || user.isSuspended) {
      throw new UnauthorizedException('Invalid administrator credentials.');
    }
    return { token: signToken(user.id, user.tokenVersion), user: toPublicFarmer(user) };
  }


  /**
   * Password reset requests always return the same response to avoid account
   * enumeration. Delivery requires RESEND_API_KEY, RESEND_FROM_EMAIL and
   * APP_WEB_URL to be configured in the API environment.
   */
  async requestPasswordReset(body: any) {
    const email = String(body?.email ?? '').trim().toLowerCase();
    if (!EMAIL_RE.test(email)) throw new BadRequestException('Enter a valid email address.');

    const user = await this.prisma.farmer.findUnique({ where: { email } });
    if (user && !user.isSuspended && process.env.RESEND_API_KEY &&
        process.env.RESEND_FROM_EMAIL) {
      const rawToken = randomBytes(32).toString('hex');
      const tokenHash = createHash('sha256').update(rawToken).digest('hex');
      await this.prisma.passwordResetToken.create({
        data: {
          farmerId: user.id,
          tokenHash,
          expiresAt: new Date(Date.now() + 30 * 60 * 1000),
        },
      });
      const resetUrl = new URL('agriflow://reset-password');
      resetUrl.searchParams.set('token', rawToken);
      const response = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: 'Bearer ' + process.env.RESEND_API_KEY,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: process.env.RESEND_FROM_EMAIL,
          to: [user.email],
          subject: 'Reset your AgriFlow password',
          html: '<p>We received a request to reset your AgriFlow password.</p><p><a href="' +
            resetUrl.toString() + '">Reset password in AgriFlow</a></p><p>Open this link on a phone with AgriFlow installed. This link expires in 30 minutes and can only be used once. If you did not request this, ignore this email.</p>',
        }),
      });
      if (!response.ok) {
        // Same response either way so delivery failures don't reveal which emails exist.
        await this.prisma.passwordResetToken.delete({ where: { tokenHash } }).catch(() => {});
        console.error('Password reset email delivery failed with status', response.status);
      }
    }

    return { message: 'If an account exists for that email, password reset instructions will be sent.' };
  }

  async resetPassword(body: any) {
    const token = String(body?.token ?? '');
    const next = String(body?.newPassword ?? '');
    if (!/^[a-f0-9]{64}$/i.test(token)) throw new BadRequestException('This reset link is invalid or expired.');
    if (next.length < 8) throw new BadRequestException('Password must be at least 8 characters.');
    const tokenHash = createHash('sha256').update(token).digest('hex');
    const reset = await this.prisma.passwordResetToken.findUnique({ where: { tokenHash } });
    if (!reset || reset.usedAt || reset.expiresAt <= new Date()) {
      throw new BadRequestException('This reset link is invalid or expired.');
    }

    const newHash = await bcrypt.hash(next, 12);
    await this.prisma.$transaction(async (tx) => {
      // Atomic claim: only one concurrent request can flip usedAt from null.
      const claimed = await tx.passwordResetToken.updateMany({
        where: { id: reset.id, usedAt: null, expiresAt: { gt: new Date() } },
        data: { usedAt: new Date() },
      });
      if (claimed.count !== 1) throw new BadRequestException('This reset link is invalid or expired.');
      await tx.farmer.update({
        where: { id: reset.farmerId },
        data: { passwordHash: newHash, tokenVersion: { increment: 1 } },
      });
      await tx.passwordResetToken.deleteMany({
        where: { farmerId: reset.farmerId, id: { not: reset.id } },
      });
    });
    return { ok: true, message: 'Password updated. You can now sign in.' };
  }

  async changePassword(userId: string, body: any) {
    const current = String(body?.currentPassword ?? '');
    const next = String(body?.newPassword ?? '');
    if (next.length < 8) throw new BadRequestException('New password must be at least 8 characters.');
    const user = await this.prisma.farmer.findUnique({ where: { id: userId } });
    if (!user?.passwordHash || !(await bcrypt.compare(current, user.passwordHash))) {
      throw new UnauthorizedException('Current password is incorrect.');
    }
    const updated = await this.prisma.$transaction(async (tx) => {
      const u = await tx.farmer.update({
        where: { id: userId },
        data: { passwordHash: await bcrypt.hash(next, 12), tokenVersion: { increment: 1 } },
      });
      await tx.passwordResetToken.deleteMany({ where: { farmerId: userId } });
      return u;
    });
    // Every other device is signed out; hand this device a fresh token so it stays signed in.
    return { ok: true, token: signToken(updated.id, updated.tokenVersion) };
  }
}
