import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { ProductService } from './product.service';

function make(deal: any) {
  const prisma: any = {
    transaction: { findUnique: jest.fn().mockResolvedValue(deal), updateMany: jest.fn().mockResolvedValue({ count: 1 }) },
    dealMessage: { count: jest.fn().mockResolvedValue(0), findFirst: jest.fn().mockResolvedValue(null), create: jest.fn().mockResolvedValue({ id: 'm' }), findMany: jest.fn().mockResolvedValue([]) },
  };
  const notifications: any = { create: jest.fn().mockResolvedValue({}) };
  const sms: any = { sendSms: jest.fn().mockResolvedValue(undefined) };
  return { svc: new ProductService(prisma, sms, notifications, { sweepIfStale: jest.fn() } as any), prisma, notifications };
}

const offer = { id: 't1', buyerId: 'b1', farmerId: 'f1', status: 'PENDING', offerBy: 'BUYER', product: { price: 100000, crop: 'Maize' }, buyer: { phone: '1' }, farmer: { phone: '2' } };

describe('price negotiation', () => {
  it('lets the seller counter a buyer price, then it is the buyer\'s turn', async () => {
    const { svc, prisma, notifications } = make(offer);
    await svc.counterOffer('t1', 'f1', 90000);
    expect(prisma.transaction.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ data: { totalAmount: 90000, serviceFee: 2700, offerBy: 'FARMER' } }),
    );
    expect(notifications.create).toHaveBeenCalledWith('b1', expect.stringContaining('90,000'), 'OFFER_COUNTERED');
  });

  it('does not let you counter your own price', async () => {
    await expect(make(offer).svc.counterOffer('t1', 'b1', 80000)).rejects.toThrow('Wait for the other person');
  });

  it('rejects prices above asking or below 30% of it', async () => {
    const { svc } = make(offer);
    await expect(svc.counterOffer('t1', 'f1', 150000)).rejects.toBeInstanceOf(BadRequestException);
    await expect(svc.counterOffer('t1', 'f1', 20000)).rejects.toBeInstanceOf(BadRequestException);
    await expect(svc.counterOffer('t1', 'f1', 'abc' as any)).rejects.toBeInstanceOf(BadRequestException);
  });

  it('keeps outsiders out of the negotiation', async () => {
    await expect(make(offer).svc.counterOffer('t1', 'stranger', 90000)).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('turns a decline into a withdrawal for the person who made the price', async () => {
    const withdraw = make({ ...offer, product: { crop: 'Maize' } });
    await withdraw.svc.rejectOffer('t1', 'b1');
    expect(withdraw.prisma.transaction.updateMany).toHaveBeenCalledWith(expect.objectContaining({ data: { status: 'CANCELLED' } }));
    const decline = make({ ...offer, product: { crop: 'Maize' } });
    await decline.svc.rejectOffer('t1', 'f1');
    expect(decline.prisma.transaction.updateMany).toHaveBeenCalledWith(expect.objectContaining({ data: { status: 'REJECTED' } }));
  });
});

describe('deal chat', () => {
  it('is private to the buyer and seller', async () => {
    const { svc } = make(offer);
    await expect(svc.getMessages('t1', 'stranger')).rejects.toBeInstanceOf(ForbiddenException);
    await expect(svc.sendMessage('t1', 'stranger', 'hi')).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('validates messages and notifies once per burst', async () => {
    const { svc, prisma, notifications } = make(offer);
    await expect(svc.sendMessage('t1', 'b1', '   ')).rejects.toBeInstanceOf(BadRequestException);
    await expect(svc.sendMessage('t1', 'b1', 'x'.repeat(501))).rejects.toBeInstanceOf(BadRequestException);
    await svc.sendMessage('t1', 'b1', 'Can you deliver on Friday?');
    expect(notifications.create).toHaveBeenCalledTimes(1);
    prisma.dealMessage.findFirst.mockResolvedValue({ id: 'earlier' });
    await svc.sendMessage('t1', 'b1', 'Thanks');
    expect(notifications.create).toHaveBeenCalledTimes(1);
  });

  it('is closed once a deal is rejected or expired', async () => {
    await expect(make({ ...offer, status: 'REJECTED' }).svc.sendMessage('t1', 'b1', 'hello')).rejects.toBeInstanceOf(BadRequestException);
  });
});
