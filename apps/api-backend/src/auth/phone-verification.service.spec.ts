import { BadRequestException, HttpException } from '@nestjs/common';
import { PhoneVerificationService } from './phone-verification.service';

process.env.JWT_SECRET = 'test-secret-test-secret-1234';

function make(opts: { recent?: number; record?: any } = {}) {
  const prisma: any = {
    phoneVerification: {
      count: jest.fn().mockResolvedValue(opts.recent ?? 0),
      create: jest.fn().mockResolvedValue({}),
      findFirst: jest.fn().mockResolvedValue(opts.record ?? null),
      update: jest.fn().mockResolvedValue({}),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
  };
  const sms = { sendSms: jest.fn() } as any;
  return { svc: new PhoneVerificationService(prisma, sms), prisma, sms };
}

describe('PhoneVerificationService', () => {
  afterEach(() => { delete process.env.REQUIRE_PHONE_VERIFICATION; });

  it('is a no-op while the check is switched off', async () => {
    const { svc, sms } = make();
    expect(await svc.sendCode('08012345678')).toEqual({ required: false });
    expect(await svc.consumeIfRequired('08012345678', undefined)).toBe(false);
    expect(sms.sendSms).not.toHaveBeenCalled();
  });

  it('texts a 6-digit code and stores only its hash', async () => {
    process.env.REQUIRE_PHONE_VERIFICATION = 'true';
    const { svc, prisma, sms } = make();
    await svc.sendCode('08012345678');
    const text: string = sms.sendSms.mock.calls[0][1];
    const code = text.match(/\d{6}/)![0];
    expect(prisma.phoneVerification.create.mock.calls[0][0].data.codeHash).not.toContain(code);
  });

  it('limits how many codes can be requested', async () => {
    process.env.REQUIRE_PHONE_VERIFICATION = 'true';
    const { svc } = make({ recent: 3 });
    await expect(svc.sendCode('08012345678')).rejects.toBeInstanceOf(HttpException);
  });

  it('accepts the right code once and rejects wrong, expired or exhausted ones', async () => {
    process.env.REQUIRE_PHONE_VERIFICATION = 'true';
    const first = make();
    await first.svc.sendCode('08012345678');
    const code = first.sms.sendSms.mock.calls[0][1].match(/\d{6}/)![0];
    const record = { id: 'r1', attempts: 0, ...first.prisma.phoneVerification.create.mock.calls[0][0].data };

    const good = make({ record });
    expect(await good.svc.consumeIfRequired('08012345678', code)).toBe(true);

    const wrong = make({ record });
    await expect(wrong.svc.consumeIfRequired('08012345678', code === '000000' ? '111111' : '000000')).rejects.toBeInstanceOf(BadRequestException);
    expect(wrong.prisma.phoneVerification.update).toHaveBeenCalled();

    const exhausted = make({ record: { ...record, attempts: 5 } });
    await expect(exhausted.svc.consumeIfRequired('08012345678', code)).rejects.toBeInstanceOf(BadRequestException);

    const none = make({ record: null });
    await expect(none.svc.consumeIfRequired('08012345678', code)).rejects.toBeInstanceOf(BadRequestException);

    await expect(make({ record }).svc.consumeIfRequired('08012345678', 'abc')).rejects.toBeInstanceOf(BadRequestException);
  });
});
