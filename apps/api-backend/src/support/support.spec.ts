import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { SupportService } from './support.service';
import { DeliveryReminderService } from '../product/delivery-reminder.service';

describe('SupportService', () => {
  const prisma: any = {
    farmer: { findUnique: jest.fn(), findMany: jest.fn().mockResolvedValue([{ id: 'a1' }]) },
    supportTicket: { count: jest.fn().mockResolvedValue(0), create: jest.fn().mockResolvedValue({ id: 't', status: 'OPEN' }), updateMany: jest.fn(), findUnique: jest.fn() },
    adminAuditLog: { create: jest.fn() },
  };
  const notifications: any = { create: jest.fn() };
  const svc = new SupportService(prisma, notifications);
  beforeEach(() => jest.clearAllMocks());

  it('validates and stores a message, then alerts admins', async () => {
    prisma.farmer.findUnique.mockResolvedValue({ name: 'A', phone: '1', email: null });
    await expect(svc.create('u', { subject: 'x', message: 'too short' })).rejects.toBeInstanceOf(BadRequestException);
    await svc.create('u', { subject: 'Payment issue', message: 'My payment is not showing up' });
    expect(prisma.supportTicket.create).toHaveBeenCalled();
    expect(notifications.create).toHaveBeenCalledWith('a1', expect.stringContaining('Payment issue'), 'SUPPORT_TICKET');
  });

  it('limits a user to 5 messages a day', async () => {
    prisma.farmer.findUnique.mockResolvedValue({ name: 'A', phone: '1', email: null });
    prisma.supportTicket.count.mockResolvedValue(5);
    await expect(svc.create('u', { subject: 'Hello', message: 'Please help me out' })).rejects.toBeInstanceOf(BadRequestException);
  });

  it('only admins can read or resolve messages', async () => {
    prisma.farmer.findUnique.mockResolvedValue({ isAdmin: false });
    await expect(svc.adminList('u')).rejects.toBeInstanceOf(ForbiddenException);
    await expect(svc.adminResolve('u', 't', 'x')).rejects.toBeInstanceOf(ForbiddenException);
  });
});

describe('DeliveryReminderService', () => {
  const day = 24 * 3600 * 1000;
  function make(deal: any) {
    const prisma: any = {
      transaction: { findMany: jest.fn().mockResolvedValue([deal]), updateMany: jest.fn().mockResolvedValue({ count: 1 }) },
      product: { updateMany: jest.fn() },
    };
    prisma.$transaction = jest.fn((fn: any) => fn(prisma));
    const notifications: any = { create: jest.fn().mockResolvedValue({}) };
    const sms: any = { sendSms: jest.fn().mockResolvedValue(undefined) };
    return { svc: new DeliveryReminderService(prisma, sms, notifications), prisma, notifications };
  }
  const base = { id: 't', productId: 'p', buyerId: 'b', farmerId: 'f', product: { crop: 'Maize' }, buyer: { phone: '1' }, farmer: { phone: '2' }, deliveryReminderAt: null, deliveryExpectedAt: null };

  it('auto-confirms delivery after the buyer stays silent, and queues the payout', async () => {
    const { svc, prisma } = make({ ...base, shippedAt: new Date(Date.now() - 6 * day) });
    await svc.sweep();
    expect(prisma.transaction.updateMany).toHaveBeenCalledWith(expect.objectContaining({ data: { status: 'COMPLETED', settlementStatus: 'PAYOUT_PENDING' } }));
    expect(prisma.product.updateMany).toHaveBeenCalled();
  });

  it('only reminds the buyer between 48 hours and the deadline', async () => {
    const { svc, prisma, notifications } = make({ ...base, shippedAt: new Date(Date.now() - 3 * day) });
    await svc.sweep();
    expect(notifications.create).toHaveBeenCalledWith('b', expect.any(String), 'DELIVERY_REMINDER');
    expect(prisma.product.updateMany).not.toHaveBeenCalled();
  });

  it('does nothing for a fresh delivery', async () => {
    const { svc, notifications } = make({ ...base, shippedAt: new Date(Date.now() - day / 2) });
    await svc.sweep();
    expect(notifications.create).not.toHaveBeenCalled();
  });
});
