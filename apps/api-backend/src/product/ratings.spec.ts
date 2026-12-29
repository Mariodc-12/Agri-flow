import { BadRequestException, ConflictException, ForbiddenException } from '@nestjs/common';
import { ProductService } from './product.service';

function make(deal: any, createImpl?: () => Promise<any>) {
  const prisma: any = {
    transaction: { findUnique: jest.fn().mockResolvedValue(deal) },
    rating: {
      create: jest.fn(createImpl ?? (async () => ({}))),
      groupBy: jest.fn().mockResolvedValue([{ farmerId: 'f1', _avg: { stars: 4.666 }, _count: { _all: 3 } }]),
    },
    farmer: { findMany: jest.fn().mockResolvedValue([{ id: 'f1', kycStatus: 'VERIFIED', avatarUrl: 'u' }, { id: 'f2', kycStatus: 'UNVERIFIED', avatarUrl: null }]) },
    product: { findMany: jest.fn().mockResolvedValue([{ id: 'p1', farmerId: 'f1', farmer: { name: 'A' } }, { id: 'p2', farmerId: 'f2', farmer: { name: 'B' } }]) },
  };
  const svc = new ProductService(prisma, {} as any, {} as any, { sweepIfStale: jest.fn() } as any);
  return { svc, prisma };
}

const done = { id: 't1', buyerId: 'b1', farmerId: 'f1', status: 'COMPLETED' };

describe('seller ratings', () => {
  it('lets the buyer rate once a deal is completed', async () => {
    const { svc, prisma } = make(done);
    await svc.rateTransaction('t1', 'b1', 5, '  great maize ');
    expect(prisma.rating.create.mock.calls[0][0].data).toMatchObject({ farmerId: 'f1', buyerId: 'b1', stars: 5, comment: 'great maize' });
  });

  it('rejects invalid star values', async () => {
    const { svc } = make(done);
    for (const bad of [0, 6, 2.5, 'x', undefined]) {
      await expect(svc.rateTransaction('t1', 'b1', bad)).rejects.toBeInstanceOf(BadRequestException);
    }
  });

  it('only the buyer can rate, never the seller themselves', async () => {
    await expect(make(done).svc.rateTransaction('t1', 'someone-else', 5)).rejects.toBeInstanceOf(ForbiddenException);
    await expect(make({ ...done, buyerId: 'f1' }).svc.rateTransaction('t1', 'f1', 5)).rejects.toBeInstanceOf(BadRequestException);
  });

  it('only after delivery is confirmed', async () => {
    await expect(make({ ...done, status: 'AWAITING_PAYMENT' }).svc.rateTransaction('t1', 'b1', 5)).rejects.toBeInstanceOf(BadRequestException);
  });

  it('one rating per deal', async () => {
    const { svc } = make(done, async () => { throw { code: 'P2002' }; });
    await expect(svc.rateTransaction('t1', 'b1', 4)).rejects.toBeInstanceOf(ConflictException);
  });

  it('listings carry verified flag, picture and rounded average', async () => {
    const { svc } = make(done);
    const items: any[] = await svc.findAll();
    expect(items[0].farmer).toMatchObject({ verified: true, avatarUrl: 'u', ratingAvg: 4.7, ratingCount: 3 });
    expect(items[1].farmer).toMatchObject({ verified: false, ratingAvg: null, ratingCount: 0 });
  });
});
