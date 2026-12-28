import { BadRequestException } from '@nestjs/common';
import { FarmerService } from './farmer.service';

const admin = { requireAdmin: jest.fn().mockResolvedValue(undefined) } as any;
const noop = { create: jest.fn(), sendSms: jest.fn() } as any;

function make(farmer: any) {
  const prisma: any = {
    farmer: { findUnique: jest.fn().mockResolvedValue(farmer), update: jest.fn() },
    adminAuditLog: { create: jest.fn() },
    $transaction: jest.fn(async (fn: any) => fn(prisma)),
  };
  prisma.farmer.update.mockResolvedValue({ ...farmer, kycStatus: 'VERIFIED' });
  return { svc: new FarmerService(prisma, admin, noop, noop), prisma };
}

describe('FarmerService KYC decisions', () => {
  beforeAll(() => {
    process.env.CLOUDINARY_CLOUD_NAME = 'c';
    process.env.CLOUDINARY_API_KEY = 'k';
    process.env.CLOUDINARY_API_SECRET = 's';
    (global as any).fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ type: 'authenticated', resource_type: 'image', bytes: 1000, format: 'jpg', version: 1 }),
    });
  });

  it('refuses to verify a farmer who has no pending ID submission', async () => {
    const { svc, prisma } = make({ id: 'f1', kycStatus: 'UNVERIFIED', phone: '0800' });
    await expect(svc.verify('a1', 'f1')).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.farmer.update).not.toHaveBeenCalled();
  });

  it('verifies a pending submission and writes an audit record', async () => {
    const { svc, prisma } = make({ id: 'f1', kycStatus: 'PENDING', kycIdPublicId: 'kyc/f1/x', phone: '0800' });
    await svc.verify('a1', 'f1');
    expect(prisma.farmer.update).toHaveBeenCalled();
    expect(prisma.adminAuditLog.create).toHaveBeenCalled();
  });

  it('requires a reason to reject', async () => {
    const { svc } = make({ id: 'f1', kycStatus: 'PENDING', kycIdPublicId: 'kyc/f1/x', phone: '0800' });
    await expect(svc.reject('a1', 'f1', '  ')).rejects.toBeInstanceOf(BadRequestException);
  });

  it('only unverifies verified farmers', async () => {
    const { svc } = make({ id: 'f1', kycStatus: 'PENDING', phone: '0800' });
    await expect(svc.unverify('a1', 'f1')).rejects.toBeInstanceOf(BadRequestException);
  });
});
