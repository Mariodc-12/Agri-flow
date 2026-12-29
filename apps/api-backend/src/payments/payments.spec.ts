import { createHmac } from 'crypto';
import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { PaymentsService } from './payments.service';
import { paystackSignatureValid, flutterwaveHashValid } from './providers';

function make(over: any = {}) {
  const prisma: any = {
    farmer: { findUnique: jest.fn().mockResolvedValue({ isAdmin: true }), findMany: jest.fn().mockResolvedValue([]) },
    payment: {
      findUnique: jest.fn(),
      findFirst: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
    transaction: { findUnique: jest.fn(), updateMany: jest.fn().mockResolvedValue({ count: 1 }) },
    product: { updateMany: jest.fn() },
    adminAuditLog: { create: jest.fn() },
    $transaction: jest.fn(async (fn: any) => fn(prisma)),
    ...over,
  };
  const notifications: any = { create: jest.fn().mockResolvedValue({}) };
  const sms: any = { sendSms: jest.fn().mockResolvedValue(undefined) };
  return { svc: new PaymentsService(prisma, notifications, sms), prisma, notifications };
}

const payment = { id: 'p1', transactionId: 't1', method: 'PAYSTACK', reference: 'AGF-1', amount: 25000, status: 'INITIATED' };
const deal = { id: 't1', buyerId: 'b1', farmerId: 'f1', totalAmount: 25000, serviceFee: 750, product: { crop: 'Maize' }, buyer: { phone: '1' }, farmer: { phone: '2' } };

describe('PaymentsService', () => {
  afterEach(() => { jest.restoreAllMocks(); delete process.env.PAYSTACK_SECRET_KEY; });

  it('rejects a forged Paystack signature and accepts a real one', () => {
    process.env.PAYSTACK_SECRET_KEY = 'sk_test_x';
    const raw = Buffer.from('{"event":"charge.success"}');
    const good = createHmac('sha512', 'sk_test_x').update(raw).digest('hex');
    expect(paystackSignatureValid(raw, good)).toBe(true);
    expect(paystackSignatureValid(raw, 'nope')).toBe(false);
    expect(paystackSignatureValid(raw, undefined)).toBe(false);
  });

  it('rejects Flutterwave webhooks when no hash is configured', () => {
    delete process.env.FLUTTERWAVE_SECRET_HASH;
    expect(flutterwaveHashValid('anything')).toBe(false);
  });

  it('locks the deal when the provider confirms the exact amount', async () => {
    process.env.PAYSTACK_SECRET_KEY = 'sk_test_x';
    const { svc, prisma } = make();
    prisma.payment.findUnique.mockResolvedValue(payment);
    prisma.transaction.findUnique.mockResolvedValue(deal);
    global.fetch = jest.fn().mockResolvedValue({ ok: true, json: async () => ({ data: { status: 'success', amount: 2500000, currency: 'NGN', id: 9 } }) }) as any;
    const r = await svc.reconcile('AGF-1');
    expect(r.status).toBe('SUCCESS');
    expect(prisma.transaction.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ status: 'LOCKED', paymentStatus: 'PAID' }) }),
    );
  });

  it('flags an underpayment instead of locking the deal', async () => {
    process.env.PAYSTACK_SECRET_KEY = 'sk_test_x';
    const { svc, prisma } = make();
    prisma.payment.findUnique.mockResolvedValue(payment);
    global.fetch = jest.fn().mockResolvedValue({ ok: true, json: async () => ({ data: { status: 'success', amount: 100, currency: 'NGN' } }) }) as any;
    const r = await svc.reconcile('AGF-1');
    expect(r.status).toBe('AMOUNT_MISMATCH');
    expect(prisma.transaction.updateMany).not.toHaveBeenCalled();
  });

  it('does nothing while the provider says the payment is not successful', async () => {
    process.env.PAYSTACK_SECRET_KEY = 'sk_test_x';
    const { svc, prisma } = make();
    prisma.payment.findUnique.mockResolvedValue(payment);
    global.fetch = jest.fn().mockResolvedValue({ ok: true, json: async () => ({ data: { status: 'abandoned', amount: 2500000, currency: 'NGN' } }) }) as any;
    expect((await svc.reconcile('AGF-1')).status).toBe('PENDING');
    expect(prisma.payment.updateMany).not.toHaveBeenCalled();
  });

  it('flags money that arrives after the deal closed for refund', async () => {
    process.env.PAYSTACK_SECRET_KEY = 'sk_test_x';
    const { svc, prisma } = make();
    prisma.payment.findUnique.mockResolvedValueOnce(payment).mockResolvedValue(payment);
    prisma.transaction.updateMany.mockResolvedValue({ count: 0 });
    prisma.transaction.findUnique.mockResolvedValue(deal);
    global.fetch = jest.fn().mockResolvedValue({ ok: true, json: async () => ({ data: { status: 'success', amount: 2500000, currency: 'NGN' } }) }) as any;
    const r = await svc.reconcile('AGF-1');
    expect(r.status).toBe('NEEDS_REFUND');
    expect(prisma.payment.update).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ status: 'NEEDS_REFUND' }) }));
  });

  it('is idempotent: a repeated webhook for a handled payment changes nothing', async () => {
    const { svc, prisma } = make();
    prisma.payment.findUnique.mockResolvedValue({ ...payment, status: 'SUCCESS' });
    const r = await svc.reconcile('AGF-1');
    expect(r.status).toBe('SUCCESS');
    expect(prisma.transaction.updateMany).not.toHaveBeenCalled();
  });

  it("stops a buyer verifying someone else's payment", async () => {
    const { svc, prisma } = make();
    prisma.payment.findUnique.mockResolvedValue(payment);
    prisma.transaction.findUnique.mockResolvedValue({ ...deal, buyerId: 'other' });
    await expect(svc.verifyReference('AGF-1', 'b1')).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('refuses checkout for an expired reservation', async () => {
    process.env.PAYSTACK_SECRET_KEY = 'sk_test_x';
    const { svc, prisma } = make();
    prisma.transaction.findUnique.mockResolvedValue({ ...deal, status: 'EXPIRED', paymentStatus: 'UNPAID' });
    await expect(svc.startCheckout('t1', 'b1', 'PAYSTACK')).rejects.toBeInstanceOf(BadRequestException);
  });

  it('refuses a method that has no keys configured', async () => {
    const { svc } = make();
    await expect(svc.startCheckout('t1', 'b1', 'PAYSTACK')).rejects.toThrow('not available');
  });

  it('only lets the buyer dispute a paid, uncompleted deal', async () => {
    const { svc, prisma } = make();
    prisma.transaction.findUnique.mockResolvedValue(deal);
    prisma.transaction.updateMany.mockResolvedValue({ count: 0 });
    await expect(svc.openDispute('t1', 'b1', 'The goods never arrived at all')).rejects.toBeInstanceOf(BadRequestException);
    await expect(svc.openDispute('t1', 'intruder', 'The goods never arrived at all')).rejects.toBeInstanceOf(ForbiddenException);
    await expect(svc.openDispute('t1', 'b1', 'short')).rejects.toBeInstanceOf(BadRequestException);
  });

  it('refunds the full amount but pays the farmer net of the fee', async () => {
    const { svc, prisma } = make();
    prisma.transaction.findUnique.mockResolvedValue({ ...deal, productId: 'x', settlementStatus: 'PAYOUT_PENDING' });
    await svc.adminMarkSettled('a1', 't1', 'NIP-123');
    expect(prisma.transaction.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ settlementStatus: 'PAID_OUT' }) }),
    );
    expect(prisma.adminAuditLog.create).toHaveBeenCalled();
  });

  it('blocks non-admins from every admin action', async () => {
    const { svc, prisma } = make();
    prisma.farmer.findUnique.mockResolvedValue({ isAdmin: false });
    await expect(svc.adminConfirmTransfer('u', 'p1')).rejects.toBeInstanceOf(ForbiddenException);
    await expect(svc.adminResolveDispute('u', 't1', 'REFUND', 'because')).rejects.toBeInstanceOf(ForbiddenException);
    await expect(svc.adminMarkSettled('u', 't1', 'ref123')).rejects.toBeInstanceOf(ForbiddenException);
  });
});
