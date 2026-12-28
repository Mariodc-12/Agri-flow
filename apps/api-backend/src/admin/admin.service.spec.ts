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
