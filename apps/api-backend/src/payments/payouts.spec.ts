import { PaymentsService } from './payments.service';
import { matchBank, namesMatch } from './payouts';

const banks = [
  { name: 'Guaranty Trust Bank', code: '058' },
  { name: 'Access Bank', code: '044' },
  { name: 'Access Bank (Diamond)', code: '063' },
  { name: 'First Bank of Nigeria', code: '011' },
  { name: 'United Bank For Africa', code: '033' },
];

function make(deal: any) {
  const prisma: any = {
    farmer: { findUnique: jest.fn().mockResolvedValue({ isAdmin: true }), findMany: jest.fn().mockResolvedValue([]) },
    transaction: {
      findUnique: jest.fn().mockResolvedValue(deal),
      findFirst: jest.fn().mockResolvedValue(deal),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
    adminAuditLog: { create: jest.fn() },
  };
  const notifications: any = { create: jest.fn().mockResolvedValue({}) };
  return { svc: new PaymentsService(prisma, notifications, { sendSms: jest.fn() } as any), prisma, notifications };
}
const deal = {
  id: 'AB-1', status: 'COMPLETED', settlementStatus: 'PAYOUT_PENDING', disputeStatus: 'NONE', payoutAttempts: 0,
  totalAmount: 10000, serviceFee: 300, farmerId: 'f1', product: { crop: 'Maize' },
  farmer: { name: 'Ada', bankName: 'GTBank', bankAccountNumber: '0123456789', bankAccountName: 'Ada Obi' },
};
const ok = (data: any) => ({ ok: true, json: async () => data });

describe('payout helpers', () => {
  it('matches bank names and aliases', () => {
    expect(matchBank(banks, 'GTBank').code).toBe('058');
    expect(matchBank(banks, 'UBA').code).toBe('033');
    expect(matchBank(banks, 'First Bank').code).toBe('011');
    expect(matchBank(banks, 'Access').code).toBe('044');
    expect(() => matchBank(banks, 'Acc')).toThrow(/several/);
    expect(() => matchBank(banks, 'Nowhere Bank')).toThrow(/Could not find/);
  });
  it('accepts a name that shares a real name part and rejects a stranger', () => {
    expect(namesMatch('Ada Obi', 'OBI ADA CHINWE')).toBe(true);
    expect(namesMatch('Ada Obi', 'JOHN SMITH')).toBe(false);
  });
});

describe('automatic payout', () => {
  beforeEach(() => {
    process.env.PAYOUT_PROVIDER = 'PAYSTACK';
    process.env.PAYSTACK_SECRET_KEY = 'sk_test_x';
  });
  afterEach(() => { delete process.env.PAYOUT_PROVIDER; delete process.env.PAYSTACK_SECRET_KEY; delete process.env.AUTO_PAYOUT; jest.restoreAllMocks(); });

  it('sends net of fee and marks paid when the provider reports success', async () => {
    const { svc, prisma } = make(deal);
    const calls: any[] = [];
    global.fetch = jest.fn(async (url: string, init: any) => {
      calls.push([url, init?.body]);
      if (url.includes('/bank?')) return ok({ data: banks });
      if (url.includes('/bank/resolve')) return ok({ data: { account_name: 'OBI ADA' } });
      if (url.includes('/transferrecipient')) return ok({ data: { recipient_code: 'RCP_1' } });
      return ok({ data: { status: 'success' } });
    }) as any;
    const r = await svc.sendPayout('admin1', 'AB-1');
    expect(r.status).toBe('PAID_OUT');
    const transfer = calls.find((c) => String(c[0]).endsWith('/transfer'));
    expect(JSON.parse(transfer[1]).amount).toBe(970000);
    expect(JSON.parse(transfer[1]).reference).toBe('agfpo-ab-1-1');
    expect(prisma.transaction.updateMany).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ settlementStatus: 'PAID_OUT' }) }));
  });

  it('refuses when the bank says the account belongs to someone else', async () => {
    const { svc, prisma } = make(deal);
    global.fetch = jest.fn(async (url: string) => {
      if (url.includes('/bank?')) return ok({ data: banks });
      return ok({ data: { account_name: 'JOHN SMITH' } });
    }) as any;
    const r = await svc.sendPayout('admin1', 'AB-1');
    expect(r.status).toBe('PAYOUT_FAILED');
    expect((global.fetch as jest.Mock).mock.calls.some((c: any[]) => String(c[0]).endsWith('/transfer'))).toBe(false);
    expect(prisma.transaction.updateMany).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ settlementStatus: 'PAYOUT_FAILED' }) }));
  });

  it('leaves a timed-out transfer in processing instead of guessing', async () => {
    const { svc, prisma } = make(deal);
    global.fetch = jest.fn(async (url: string) => {
      if (url.includes('/bank?')) return ok({ data: banks });
      if (url.includes('/bank/resolve')) return ok({ data: { account_name: 'OBI ADA' } });
      if (url.includes('/transferrecipient')) return ok({ data: { recipient_code: 'RCP_1' } });
      throw new Error('This operation was aborted');
    }) as any;
    const r = await svc.sendPayout('admin1', 'AB-1');
    expect(r.status).toBe('PAYOUT_PROCESSING');
    expect(prisma.transaction.updateMany).not.toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ settlementStatus: 'PAID_OUT' }) }));
  });

  it('will not send twice when another caller already claimed the payout', async () => {
    const { svc, prisma } = make(deal);
    prisma.transaction.updateMany.mockResolvedValue({ count: 0 });
    global.fetch = jest.fn() as any;
    await expect(svc.sendPayout('admin1', 'AB-1')).rejects.toThrow(/already/);
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it('blocks open disputes and over-limit automatic sends', async () => {
    const a = make({ ...deal, disputeStatus: 'OPEN' });
    await expect(a.svc.sendPayout('admin1', 'AB-1')).rejects.toThrow(/not waiting/);
    const b = make({ ...deal, totalAmount: 900000 });
    await expect(b.svc.sendPayout(null, 'AB-1')).rejects.toThrow(/limit/);
  });

  it('marks a payout paid from a signed success webhook, once', async () => {
    const { svc, prisma, notifications } = make({ ...deal, settlementStatus: 'PAYOUT_PROCESSING' });
    await svc.handlePaystackEvent({ event: 'transfer.success', data: { reference: 'agfpo-ab-1-1' } });
    expect(prisma.transaction.updateMany).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ settlementStatus: 'PAID_OUT' }) }));
    expect(notifications.create).toHaveBeenCalledWith('f1', expect.stringContaining('sent to your bank'), 'PAYOUT_SENT');
    prisma.transaction.updateMany.mockResolvedValue({ count: 0 });
    notifications.create.mockClear();
    await svc.handlePaystackEvent({ event: 'transfer.success', data: { reference: 'agfpo-ab-1-1' } });
    expect(notifications.create).not.toHaveBeenCalled();
  });
});
