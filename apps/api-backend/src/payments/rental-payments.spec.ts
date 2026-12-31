import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { RentalPaymentsService } from './rental-payments.service';
import { BookingsService } from '../bookings/bookings.service';

function make(booking: any, extra: any = {}) {
  const prisma: any = {
    farmer: { findUnique: jest.fn().mockResolvedValue({ isAdmin: true, bankName: 'GTBank', bankAccountNumber: '0123456789', bankAccountName: 'Ola Ade' }), findMany: jest.fn().mockResolvedValue([]) },
    equipment: { findUnique: jest.fn().mockResolvedValue({ name: 'Tractor' }), findMany: jest.fn().mockResolvedValue([]) },
    equipmentBooking: { findUnique: jest.fn().mockResolvedValue(booking), findFirst: jest.fn().mockResolvedValue(booking), findMany: jest.fn().mockResolvedValue([]), updateMany: jest.fn().mockResolvedValue({ count: 1 }) },
    payment: { findFirst: jest.fn(), create: jest.fn(), updateMany: jest.fn().mockResolvedValue({ count: 1 }) },
    adminAuditLog: { create: jest.fn() },
    ...extra,
  };
  const notifications: any = { create: jest.fn().mockResolvedValue({}) };
  return { svc: new RentalPaymentsService(prisma, notifications), prisma, notifications };
}
const day = 24 * 3600 * 1000;
const paid = {
  id: 'B-1', equipmentId: 'e1', renterId: 'r1', ownerId: 'o1', status: 'APPROVED', paymentStatus: 'PAID', settlementStatus: 'NONE', disputeStatus: 'NONE',
  totalAmount: 100000, serviceFee: 3000, payoutAttempts: 0, startDate: new Date(Date.now() - 2 * day), endDate: new Date(Date.now() - day),
};
const ok = (data: any) => ({ ok: true, json: async () => data });

describe('rental payments', () => {
  afterEach(() => { delete process.env.PAYOUT_PROVIDER; delete process.env.PAYSTACK_SECRET_KEY; jest.restoreAllMocks(); });

  it('only the renter can pay, and only an approved unpaid booking', async () => {
    process.env.PAYSTACK_SECRET_KEY = 'sk_test_x';
    const a = make({ ...paid, paymentStatus: 'UNPAID' });
    await expect(a.svc.startCheckout('B-1', 'someone-else', 'PAYSTACK')).rejects.toBeInstanceOf(ForbiddenException);
    const b = make({ ...paid, paymentStatus: 'PAID' });
    await expect(b.svc.startCheckout('B-1', 'r1', 'PAYSTACK')).rejects.toThrow(/not waiting for payment/);
    const c = make({ ...paid, paymentStatus: 'UNPAID', paymentDueAt: new Date(Date.now() - 1000) });
    await expect(c.svc.startCheckout('B-1', 'r1', 'PAYSTACK')).rejects.toThrow(/passed/);
  });

  it('confirming releases the payout once, and only to the renter', async () => {
    const { svc, prisma, notifications } = make(paid);
    await expect(svc.confirmRental('B-1', 'o1')).rejects.toBeInstanceOf(ForbiddenException);
    expect(await svc.confirmRental('B-1', 'r1')).toEqual({ status: 'PAYOUT_PENDING' });
    expect(prisma.equipmentBooking.updateMany).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ settlementStatus: 'PAYOUT_PENDING' }) }));
    expect(notifications.create).toHaveBeenCalledWith('o1', expect.stringContaining('payout'), 'PAYOUT_QUEUED');
    prisma.equipmentBooking.updateMany.mockResolvedValue({ count: 0 });
    await expect(svc.confirmRental('B-1', 'r1')).rejects.toBeInstanceOf(BadRequestException);
  });

  it('a reported problem needs a real description and freezes the money', async () => {
    const { svc, prisma } = make(paid);
    await expect(svc.reportProblem('B-1', 'r1', 'bad')).rejects.toBeInstanceOf(BadRequestException);
    expect(await svc.reportProblem('B-1', 'r1', 'The tractor broke down after an hour')).toEqual({ status: 'OPEN' });
    expect(prisma.equipmentBooking.updateMany).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ settlementStatus: 'NONE', disputeStatus: 'NONE' }) }));
  });

  it('sends the owner net of the 3% fee with a booking reference', async () => {
    process.env.PAYOUT_PROVIDER = 'PAYSTACK';
    process.env.PAYSTACK_SECRET_KEY = 'sk_test_x';
    const { svc, prisma } = make({ ...paid, settlementStatus: 'PAYOUT_PENDING' });
    const calls: any[] = [];
    global.fetch = jest.fn(async (url: string, init: any) => {
      calls.push([url, init?.body]);
      if (url.includes('/bank?')) return ok({ data: [{ name: 'Guaranty Trust Bank', code: '058' }] });
      if (url.includes('/bank/resolve')) return ok({ data: { account_name: 'ADE OLA' } });
      if (url.includes('/transferrecipient')) return ok({ data: { recipient_code: 'RCP' } });
      return ok({ data: { status: 'success' } });
    }) as any;
    prisma.equipmentBooking.findFirst.mockResolvedValue({ ...paid, settlementStatus: 'PAYOUT_PROCESSING', settlementReference: 'agfpb-b-1-1' });
    const r = await svc.sendPayout('admin1', 'B-1');
    expect(r.status).toBe('PAID_OUT');
    const t = JSON.parse(calls.find((c) => String(c[0]).endsWith('/transfer'))[1]);
    expect(t.amount).toBe(9700000);
    expect(t.reference).toBe('agfpb-b-1-1');
  });

  it('refuses to pay out during an open dispute', async () => {
    process.env.PAYOUT_PROVIDER = 'PAYSTACK';
    process.env.PAYSTACK_SECRET_KEY = 'sk_test_x';
    const { svc } = make({ ...paid, settlementStatus: 'PAYOUT_PENDING', disputeStatus: 'OPEN' });
    await expect(svc.sendPayout('admin1', 'B-1')).rejects.toThrow(/not waiting/);
  });

  it('the timer cancels unpaid bookings and releases untouched rentals', async () => {
    const { svc, prisma, notifications } = make(paid);
    prisma.equipmentBooking.findMany
      .mockResolvedValueOnce([{ ...paid, paymentStatus: 'UNPAID' }])
      .mockResolvedValueOnce([{ ...paid, endDate: new Date(Date.now() - 5 * day) }]);
    await svc.sweep();
    expect(prisma.equipmentBooking.updateMany).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ status: 'CANCELLED' }) }));
    expect(prisma.equipmentBooking.updateMany).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ settlementStatus: 'PAYOUT_PENDING' }) }));
    expect(notifications.create).toHaveBeenCalledWith('o1', expect.stringContaining('ended with no problem'), 'PAYOUT_QUEUED');
  });

  it('a later payment for a closed booking is flagged for refund, not applied', async () => {
    const tx: any = {
      payment: { updateMany: jest.fn().mockResolvedValue({ count: 1 }), findUnique: jest.fn().mockResolvedValue({ id: 'p1', transactionId: 'B-1', method: 'PAYSTACK', reference: 'AGF-1', amount: 100000 }), update: jest.fn() },
      equipmentBooking: { findUnique: jest.fn().mockResolvedValue(paid), updateMany: jest.fn().mockResolvedValue({ count: 0 }) },
    };
    const { svc, prisma } = make(paid);
    prisma.$transaction = jest.fn((fn: any) => fn(tx));
    expect(await svc.applyPaid('p1', ['INITIATED'])).toBe('NEEDS_REFUND');
    expect(tx.payment.update).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ status: 'NEEDS_REFUND' }) }));
  });
});

describe('booking approval and cancellation with online payment', () => {
  const requested = { id: 'B-1', equipmentId: 'e1', renterId: 'r1', ownerId: 'o1', status: 'REQUESTED', paymentStatus: 'NONE', settlementStatus: 'NONE', disputeStatus: 'NONE', totalAmount: 50000, startDate: new Date(Date.now() + 5 * day), endDate: new Date(Date.now() + 6 * day) };
  function bookings(b: any, ownerBank: any = { bankName: 'GTBank', bankAccountNumber: '0123456789', bankAccountName: 'Ola Ade' }) {
    const prisma: any = {
      equipmentBooking: { findUnique: jest.fn().mockResolvedValue(b), findMany: jest.fn().mockResolvedValue([]), updateMany: jest.fn().mockResolvedValue({ count: 1 }) },
      equipment: { findUnique: jest.fn().mockResolvedValue({ name: 'Tractor' }) },
      farmer: { findUnique: jest.fn().mockResolvedValue(ownerBank), findMany: jest.fn().mockResolvedValue([{ id: 'admin1' }]) },
      $queryRaw: jest.fn().mockResolvedValue([]),
    };
    // approve() now runs inside a transaction that locks the equipment row; the mock runs it on the same fake client.
    prisma.$transaction = jest.fn((fn: any) => fn(prisma));
    const notifications: any = { create: jest.fn().mockResolvedValue({}) };
    return { svc: new BookingsService(prisma, notifications), prisma, notifications };
  }
  beforeEach(() => { process.env.PAYSTACK_SECRET_KEY = 'sk_test_x'; });
  afterEach(() => { delete process.env.PAYSTACK_SECRET_KEY; });

  it('approving asks the renter to pay, and needs the owner bank account', async () => {
    const a = bookings(requested, { bankName: null });
    await expect(a.svc.approve('o1', 'B-1')).rejects.toThrow(/bank account/);
    const { svc, prisma, notifications } = bookings(requested);
    await svc.approve('o1', 'B-1');
    expect(prisma.equipmentBooking.updateMany).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ status: 'APPROVED', paymentStatus: 'UNPAID' }) }));
    expect(notifications.create).toHaveBeenCalledWith('r1', expect.stringContaining('Pay ₦50,000'), 'BOOKING_APPROVED');
  });

  it('approving keeps the old behaviour when no payment method is set up', async () => {
    delete process.env.PAYSTACK_SECRET_KEY;
    const { svc, prisma } = bookings(requested);
    await svc.approve('o1', 'B-1');
    expect(prisma.equipmentBooking.updateMany).toHaveBeenCalledWith(expect.objectContaining({ data: { status: 'APPROVED' } }));
  });

  it('cancelling a paid booking queues a refund; too close to the start is refused for the renter', async () => {
    const paidFar = { ...requested, status: 'APPROVED', paymentStatus: 'PAID' };
    const { svc, prisma } = bookings(paidFar);
    await svc.cancel('r1', 'B-1');
    expect(prisma.equipmentBooking.updateMany).toHaveBeenCalledWith(expect.objectContaining({ data: { status: 'CANCELLED', settlementStatus: 'REFUND_PENDING' } }));
    const soon = bookings({ ...paidFar, startDate: new Date(Date.now() + 3 * 3600 * 1000) });
    await expect(soon.svc.cancel('r1', 'B-1')).rejects.toThrow(/too late/);
    await soon.svc.cancel('o1', 'B-1');
  });

  it('cannot cancel while a bank transfer is being checked or a problem is open', async () => {
    const a = bookings({ ...requested, status: 'APPROVED', paymentStatus: 'PENDING_CONFIRMATION' });
    await expect(a.svc.cancel('r1', 'B-1')).rejects.toThrow(/being checked/);
    const b = bookings({ ...requested, status: 'APPROVED', paymentStatus: 'PAID', disputeStatus: 'OPEN' });
    await expect(b.svc.cancel('r1', 'B-1')).rejects.toThrow(/reviewed/);
  });
});
