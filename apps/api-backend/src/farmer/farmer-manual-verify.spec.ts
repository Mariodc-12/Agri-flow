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
