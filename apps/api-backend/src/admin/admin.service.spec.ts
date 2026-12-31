import { ForbiddenException } from '@nestjs/common';
import { AdminService } from './admin.service';
import { PrismaService } from '../prisma/prisma.service';

describe('AdminService moderation', () => {
  const tx = {
    farmer: { update: jest.fn() },
    product: { update: jest.fn() },
    adminAuditLog: { create: jest.fn() },
  };
  const prisma = {
    farmer: { findUnique: jest.fn() },
    product: { findUnique: jest.fn() },
    adminAuditLog: { findMany: jest.fn() },
    $transaction: jest.fn(),
  };
  let service: AdminService;

  beforeEach(() => {
    jest.clearAllMocks();
    prisma.$transaction.mockImplementation((callback: (client: typeof tx) => unknown) => callback(tx));
    service = new AdminService(prisma as unknown as PrismaService);
  });

  it('suspends a non-admin account and records the reason in the audit log', async () => {
    const admin = { id: 'admin-1', isAdmin: true };
    const target = { id: 'farmer-1', isAdmin: false };
    const updated = { id: 'farmer-1', name: 'Farmer', isSuspended: true, suspensionReason: 'Policy violation' };
    prisma.farmer.findUnique
      .mockResolvedValueOnce(admin)
      .mockResolvedValueOnce(target);
    tx.farmer.update.mockResolvedValue(updated);
    tx.adminAuditLog.create.mockResolvedValue({ id: 'log-1' });

    await expect(service.suspendUser('admin-1', 'farmer-1', 'Policy violation')).resolves.toEqual(updated);
    expect(tx.farmer.update).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: 'farmer-1' },
      data: expect.objectContaining({ isSuspended: true, suspensionReason: 'Policy violation' }),
    }));
    expect(tx.adminAuditLog.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ adminId: 'admin-1', action: 'USER_SUSPENDED', entityId: 'farmer-1' }),
    }));
  });

  it('prevents an administrator from suspending another administrator', async () => {
    prisma.farmer.findUnique
      .mockResolvedValueOnce({ id: 'admin-1', isAdmin: true })
      .mockResolvedValueOnce({ id: 'admin-2', isAdmin: true });

    await expect(service.suspendUser('admin-1', 'admin-2')).rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('refuses to remove a listing that is already involved in a deal', async () => {
    prisma.farmer.findUnique.mockResolvedValueOnce({ id: 'admin-1', isAdmin: true });
    prisma.product.findUnique.mockResolvedValue({ id: 'product-1', status: 'RESERVED_AWAITING_PAYMENT' });

    await expect(service.removeListing('admin-1', 'product-1', 'Reported')).rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('does not expose audit history to non-administrators', async () => {
    prisma.farmer.findUnique.mockResolvedValue(null);

    await expect(service.auditLogs('user-1')).rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.adminAuditLog.findMany).not.toHaveBeenCalled();
  });
});

describe('AdminService account edit and delete', () => {
  const tx: any = {
    farmer: { update: jest.fn().mockResolvedValue({ id: 'u1' }), delete: jest.fn() },
    buyer: { updateMany: jest.fn(), deleteMany: jest.fn() },
    notification: { deleteMany: jest.fn() },
    passwordResetToken: { deleteMany: jest.fn() },
    priceAlert: { deleteMany: jest.fn() },
    buyRequest: { deleteMany: jest.fn() },
    buyRequestReply: { deleteMany: jest.fn(), updateMany: jest.fn() },
    supportTicket: { updateMany: jest.fn() },
    product: { deleteMany: jest.fn() },
    equipment: { deleteMany: jest.fn() },
    phoneVerification: { deleteMany: jest.fn() },
    adminAuditLog: { create: jest.fn() },
  };
  const prisma: any = {
    farmer: { findUnique: jest.fn() },
    equipmentBooking: { count: jest.fn().mockResolvedValue(0) },
    transaction: { count: jest.fn() },
    product: { findMany: jest.fn().mockResolvedValue([]) },
    equipment: { findMany: jest.fn().mockResolvedValue([]) },
    $transaction: jest.fn((fn: any) => fn(tx)),
  };
  const service = new AdminService(prisma as unknown as PrismaService);
  const asAdmin = (target: any) => prisma.farmer.findUnique.mockResolvedValueOnce({ id: 'a1', isAdmin: true }).mockResolvedValueOnce(target);

  beforeEach(() => jest.clearAllMocks());

  it('refuses to delete an account that has deals', async () => {
    asAdmin({ id: 'u1', isAdmin: false, phone: '1' });
    prisma.transaction.count.mockResolvedValue(2);
    await expect(service.deleteUser('a1', 'u1')).rejects.toThrow('deal history');
    expect(tx.farmer.delete).not.toHaveBeenCalled();
  });

  it('refuses to delete an account that has rental bookings', async () => {
    asAdmin({ id: 'u1', isAdmin: false, phone: '1' });
    prisma.transaction.count.mockResolvedValue(0);
    prisma.equipmentBooking.count.mockResolvedValueOnce(1);
    await expect(service.deleteUser('a1', 'u1')).rejects.toThrow('rental history');
    expect(tx.farmer.delete).not.toHaveBeenCalled();
  });

  it('deletes a clean account and audits it', async () => {
    asAdmin({ id: 'u1', isAdmin: false, phone: '0801', name: 'T', email: null, username: null });
    prisma.transaction.count.mockResolvedValue(0);
    await service.deleteUser('a1', 'u1');
    expect(tx.farmer.delete).toHaveBeenCalledWith({ where: { id: 'u1' } });
    expect(tx.adminAuditLog.create).toHaveBeenCalled();
  });

  it('never deletes administrators or the caller', async () => {
    prisma.farmer.findUnique.mockResolvedValueOnce({ id: 'a1', isAdmin: true });
    await expect(service.deleteUser('a1', 'a1')).rejects.toBeInstanceOf(ForbiddenException);
    asAdmin({ id: 'a2', isAdmin: true });
    await expect(service.deleteUser('a1', 'a2')).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('edits details, validates them and signs the user out when the password changes', async () => {
    asAdmin({ id: 'u1', isAdmin: false });
    await service.updateUser('a1', 'u1', { name: 'New Name', newPassword: 'longenough1' });
    const data = tx.farmer.update.mock.calls[0][0].data;
    expect(data.name).toBe('New Name');
    expect(data.passwordHash).toBeDefined();
    expect(data.tokenVersion).toEqual({ increment: 1 });
    asAdmin({ id: 'u1', isAdmin: false });
    await expect(service.updateUser('a1', 'u1', { phone: 'abc' })).rejects.toThrow('valid phone');
  });

  it('does not let one admin edit another admin', async () => {
    asAdmin({ id: 'a2', isAdmin: true });
    await expect(service.updateUser('a1', 'a2', { name: 'Hacked' })).rejects.toBeInstanceOf(ForbiddenException);
  });
});
