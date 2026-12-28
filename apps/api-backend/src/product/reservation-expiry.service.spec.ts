import { ReservationExpiryService } from './reservation-expiry.service';

function make(claimCount: number) {
  const tx = {
    transaction: { updateMany: jest.fn().mockResolvedValue({ count: claimCount }) },
    product: { updateMany: jest.fn().mockResolvedValue({ count: 1 }) },
  };
  const prisma: any = {
    transaction: {
      findMany: jest.fn().mockResolvedValue([
        { id: 't1', productId: 'p1', buyerId: 'b', farmerId: 'f', product: { crop: 'Maize' }, buyer: { phone: '1' }, farmer: { phone: '2' } },
      ]),
    },
    $transaction: jest.fn(async (fn: any) => fn(tx)),
  };
  const sms = { sendSms: jest.fn() } as any;
  const notifications = { create: jest.fn() } as any;
  return { svc: new ReservationExpiryService(prisma, sms, notifications), tx, sms, notifications };
}

describe('ReservationExpiryService', () => {
  it('expires an overdue unpaid reservation, frees the product and notifies both sides', async () => {
    const { svc, tx, notifications, sms } = make(1);
    expect(await svc.sweep()).toBe(1);
    expect(tx.transaction.updateMany.mock.calls[0][0].data).toEqual({ status: 'EXPIRED' });
    expect(tx.product.updateMany.mock.calls[0][0].data).toEqual({ status: 'AVAILABLE' });
    expect(notifications.create).toHaveBeenCalledTimes(2);
    expect(sms.sendSms).toHaveBeenCalledTimes(2);
  });

  it('does nothing when another request already changed the deal', async () => {
    const { svc, tx, notifications } = make(0);
    expect(await svc.sweep()).toBe(0);
    expect(tx.product.updateMany).not.toHaveBeenCalled();
    expect(notifications.create).not.toHaveBeenCalled();
  });
});
