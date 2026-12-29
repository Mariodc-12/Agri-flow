import { BadRequestException, HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { createHmac, randomInt, timingSafeEqual } from 'crypto';
import { PrismaService } from '../prisma/prisma.service';
import { SmsService } from '../notifications/sms.service';

const PHONE_RE = /^\+?\d{10,15}$/;
const CODE_TTL_MS = 10 * 60 * 1000;
const MAX_ATTEMPTS = 5;
const MAX_SENDS_PER_WINDOW = 3;
const SEND_WINDOW_MS = 15 * 60 * 1000;

export function phoneVerificationRequired(): boolean {
  return process.env.REQUIRE_PHONE_VERIFICATION === 'true';
}

@Injectable()
export class PhoneVerificationService {
  constructor(private prisma: PrismaService, private sms: SmsService) {}

  private hash(phone: string, code: string) {
    return createHmac('sha256', process.env.JWT_SECRET || '').update(`${phone}:${code}`).digest('hex');
  }

  /** Sends a 6-digit code by SMS. A no-op (required:false) while verification is switched off. */
  async sendCode(rawPhone: string) {
    if (!phoneVerificationRequired()) return { required: false };
    const phone = String(rawPhone ?? '').replace(/\s+/g, '');
    if (!PHONE_RE.test(phone)) throw new BadRequestException('Enter a valid phone number.');

    const recent = await this.prisma.phoneVerification.count({
      where: { phone, createdAt: { gt: new Date(Date.now() - SEND_WINDOW_MS) } },
    });
    if (recent >= MAX_SENDS_PER_WINDOW) {
      throw new HttpException('Too many codes requested. Try again in a few minutes.', HttpStatus.TOO_MANY_REQUESTS);
    }
    const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
    await this.prisma.phoneVerification.create({
      data: { phone, codeHash: this.hash(phone, code), expiresAt: new Date(Date.now() + CODE_TTL_MS) },
    });
    await this.sms.sendSms(phone, `AgriFlow: your verification code is ${code}. It expires in 10 minutes. Do not share it.`);
    return { required: true, sent: true };
  }

  /** Returns true when a valid code was consumed, false when verification is off. Throws when required but wrong. */
  async consumeIfRequired(phone: string, rawCode: unknown): Promise<boolean> {
    if (!phoneVerificationRequired()) return false;
    const code = String(rawCode ?? '').trim();
    if (!/^\d{6}$/.test(code)) throw new BadRequestException('Enter the 6-digit code sent to your phone.');

    const record = await this.prisma.phoneVerification.findFirst({
      where: { phone, usedAt: null, expiresAt: { gt: new Date() } },
      orderBy: { createdAt: 'desc' },
    });
    if (!record || record.attempts >= MAX_ATTEMPTS) {
      throw new BadRequestException('That code is invalid or expired. Request a new one.');
    }
    const expected = Buffer.from(record.codeHash, 'hex');
    const given = Buffer.from(this.hash(phone, code), 'hex');
    const ok = expected.length === given.length && timingSafeEqual(expected, given);
    if (!ok) {
      await this.prisma.phoneVerification.update({ where: { id: record.id }, data: { attempts: { increment: 1 } } });
      throw new BadRequestException('That code is incorrect.');
    }
    // Single use: only one concurrent request can claim it.
    const claimed = await this.prisma.phoneVerification.updateMany({
      where: { id: record.id, usedAt: null },
      data: { usedAt: new Date() },
    });
    if (claimed.count !== 1) throw new BadRequestException('That code is invalid or expired. Request a new one.');
    return true;
  }
}
