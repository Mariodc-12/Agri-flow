import { FarmerService } from './farmer.service';

function make(farmer: any) {
  const tx: any = { farmer: { update: jest.fn().mockResolvedValue({ id: 'f1', name: 'A', phone: '0801', kycStatus: 'VERIFIED' }) }, adminAuditLog: { create: jest.fn() } };
  const prisma: any = { farmer: { findUnique: jest.fn().mockResolvedValue(farmer) }, $transaction: jest.fn((fn: any) => fn(tx)) };
  const auth: any = { requireAdmin: jest.fn().mockResolvedValue({}) };
  const notifications: any = { create: jest.fn() };
  const sms: any = { sendSms: jest.fn() };
  const svc: any = new (FarmerService as any)(prisma, auth, notifications, sms);
  return { svc, tx, notifications };
}

describe('manual verification', () => {
  it('needs a reason', async () => {
    const { svc } = make({ id: 'f1', kycStatus: 'UNVERIFIED' });
    await expect(svc.manualVerify('a1', 'f1', ' ')).rejects.toThrow(/reason/);
  });
  it('verifies without an ID, audits and notifies', async () => {
    const { svc, tx, notifications } = make({ id: 'f1', phone: '0801', kycStatus: 'UNVERIFIED' });
    await svc.manualVerify('a1', 'f1', 'Known cooperative member');
    expect(tx.farmer.update).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ kycStatus: 'VERIFIED', verifiedBy: 'a1' }) }));
    expect(tx.adminAuditLog.create).toHaveBeenCalledWith({ data: expect.objectContaining({ action: 'KYC_MANUAL_VERIFIED' }) });
    expect(notifications.create).toHaveBeenCalled();
  });
  it('refuses admins and already verified accounts', async () => {
    await expect(make({ id: 'f1', isAdmin: true, kycStatus: 'UNVERIFIED' }).svc.manualVerify('a1', 'f1', 'because')).rejects.toThrow(/Administrator/);
    await expect(make({ id: 'f1', kycStatus: 'VERIFIED' }).svc.manualVerify('a1', 'f1', 'because')).rejects.toThrow(/already/);
  });
});

import * as bcrypt from 'bcryptjs';

describe('self-service account deletion', () => {
  function build(over: any = {}) {
    const hash = bcrypt.hashSync('secret-pass', 4);
    const tx: any = {
      notification: { deleteMany: jest.fn() }, passwordResetToken: { deleteMany: jest.fn() }, phoneVerification: { deleteMany: jest.fn() },
      priceAlert: { deleteMany: jest.fn() }, buyRequest: { updateMany: jest.fn() }, product: { updateMany: jest.fn() }, equipment: { updateMany: jest.fn() },
      farmer: { update: jest.fn() }, adminAuditLog: { create: jest.fn() }, buyer: { updateMany: jest.fn() },
    };
    const prisma: any = {
      farmer: { findUnique: jest.fn().mockResolvedValue({ id: 'u1', phone: '0801', passwordHash: hash, isAdmin: false, avatarUrl: null, ...over.me }) },
      transaction: { count: jest.fn().mockResolvedValue(over.openDeals ?? 0) },
      equipmentBooking: { count: jest.fn().mockResolvedValue(over.openRentals ?? 0) },
      product: { findMany: jest.fn().mockResolvedValue([]) }, equipment: { findMany: jest.fn().mockResolvedValue([]) },
      $transaction: jest.fn((fn: any) => fn(tx)),
    };
    const svc: any = new (FarmerService as any)(prisma, {}, {}, {});
    return { svc, tx };
  }

  it('needs the right password', async () => {
    await expect(build().svc.deleteOwnAccount('u1', 'wrong')).rejects.toThrow(/password/);
    await expect(build().svc.deleteOwnAccount('u1', '')).rejects.toThrow(/password/);
  });
  it('is refused while a deal or rental is in progress', async () => {
    await expect(build({ openDeals: 1 }).svc.deleteOwnAccount('u1', 'secret-pass')).rejects.toThrow(/in progress/);
    await expect(build({ openRentals: 2 }).svc.deleteOwnAccount('u1', 'secret-pass')).rejects.toThrow(/in progress/);
  });
  it('admins cannot delete themselves here', async () => {
    await expect(build({ me: { isAdmin: true } }).svc.deleteOwnAccount('u1', 'secret-pass')).rejects.toThrow(/Administrator/);
  });
  it('anonymises the account, clears ID and bank data, removes listings and ends sessions', async () => {
    const { svc, tx } = build();
    expect(await svc.deleteOwnAccount('u1', 'secret-pass')).toEqual({ deleted: true });
    const data = tx.farmer.update.mock.calls[0][0].data;
    expect(data).toMatchObject({ name: 'Deleted user', phone: 'deleted-u1', passwordHash: null, kycNin: null, bankAccountNumber: null, isSuspended: true, tokenVersion: { increment: 1 } });
    expect(tx.product.updateMany).toHaveBeenCalledWith(expect.objectContaining({ data: { status: 'REMOVED', images: [] } }));
    expect(tx.buyer.updateMany).toHaveBeenCalledWith({ where: { id: 'u1' }, data: { name: 'Deleted user', phone: 'deleted-u1' } });
  });
});
