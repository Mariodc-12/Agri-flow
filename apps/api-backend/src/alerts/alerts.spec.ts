import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { AlertsService } from './alerts.service';
import { RequestsService } from '../requests/requests.service';
import { coarsePin } from '../product/product.service';

function alertsSvc(over: any = {}) {
  const prisma: any = {
    priceAlert: { count: jest.fn().mockResolvedValue(0), create: jest.fn(async (a: any) => a.data), findMany: jest.fn().mockResolvedValue([]), updateMany: jest.fn().mockResolvedValue({ count: 1 }) },
    product: { aggregate: jest.fn().mockResolvedValue({ _min: { price: 800 }, _avg: { price: 1000 } }) },
    ...over,
  };
  prisma.$executeRaw = jest.fn();
  prisma.$transaction = jest.fn((fn: any) => fn(prisma));
  const notifications: any = { create: jest.fn().mockResolvedValue({}) };
  return { svc: new AlertsService(prisma, notifications), prisma, notifications };
}

describe('price alerts', () => {
  it('validates input and caps active alerts', async () => {
    const { svc, prisma } = alertsSvc();
    await expect(svc.create('u1', { crop: 'm', direction: 'BELOW', target: 5 })).rejects.toBeInstanceOf(BadRequestException);
    await expect(svc.create('u1', { crop: 'maize', direction: 'SIDEWAYS', target: 5 })).rejects.toBeInstanceOf(BadRequestException);
    await expect(svc.create('u1', { crop: 'maize', direction: 'BELOW', target: -1 })).rejects.toBeInstanceOf(BadRequestException);
    prisma.priceAlert.count.mockResolvedValue(10);
    await expect(svc.create('u1', { crop: 'maize', direction: 'BELOW', target: 900 })).rejects.toThrow(/10 active/);
  });

  it('fires a BELOW alert once when a cheap listing appears, and an ABOVE alert on the average', async () => {
    const { svc, prisma, notifications } = alertsSvc();
    prisma.priceAlert.findMany.mockResolvedValue([
      { id: 'a1', userId: 'b1', crop: 'Maize', direction: 'BELOW', target: 900 },
      { id: 'a2', userId: 'b2', crop: 'Maize', direction: 'BELOW', target: 700 },
      { id: 'a3', userId: 'b3', crop: 'Maize', direction: 'ABOVE', target: 950 },
      { id: 'a4', userId: 'b4', crop: 'Maize', direction: 'ABOVE', target: 2000 },
    ]);
    const fired = await svc.evaluateListing({ crop: 'maize', farmerId: 'f1' });
    expect(fired).toBe(2);
    expect(notifications.create).toHaveBeenCalledWith('b1', expect.stringContaining('₦800'), 'PRICE_ALERT');
    expect(notifications.create).toHaveBeenCalledWith('b3', expect.stringContaining('average'), 'PRICE_ALERT');
  });

  it('does not notify twice when another listing already switched the alert off', async () => {
    const { svc, prisma, notifications } = alertsSvc();
    prisma.priceAlert.findMany.mockResolvedValue([{ id: 'a1', userId: 'b1', crop: 'Maize', direction: 'BELOW', target: 900 }]);
    prisma.priceAlert.updateMany.mockResolvedValue({ count: 0 });
    expect(await svc.evaluateListing({ crop: 'Maize', farmerId: 'f1' })).toBe(0);
    expect(notifications.create).not.toHaveBeenCalled();
  });
});

describe('map pin', () => {
  it('rounds to about 1 km and rejects nonsense', () => {
    expect(coarsePin(7.377123, 3.947456)).toEqual({ lat: 7.38, lng: 3.95 });
    expect(coarsePin(undefined, undefined)).toEqual({});
    expect(() => coarsePin(120, 3)).toThrow(BadRequestException);
    expect(() => coarsePin('x', 3)).toThrow(BadRequestException);
  });
});

function reqSvc(user: any = { id: 'f1', name: 'Ada Obi', isAdmin: false, kycStatus: 'VERIFIED', accountType: 'FARMER' }) {
  const prisma: any = {
    farmer: { findUnique: jest.fn().mockResolvedValue(user), findMany: jest.fn().mockResolvedValue([]) },
    buyRequest: { count: jest.fn().mockResolvedValue(0), create: jest.fn(async (a: any) => a.data), findUnique: jest.fn(), findMany: jest.fn().mockResolvedValue([]), updateMany: jest.fn().mockResolvedValue({ count: 1 }) },
    buyRequestReply: { create: jest.fn(async (a: any) => a.data) },
    product: { findFirst: jest.fn() },
  };
  prisma.$executeRaw = jest.fn();
  prisma.$transaction = jest.fn((fn: any) => fn(prisma));
  const notifications: any = { create: jest.fn().mockResolvedValue({}) };
  return { svc: new RequestsService(prisma, notifications), prisma, notifications };
}
const openReq = { id: 'r1', buyerId: 'b1', crop: 'Maize', unit: 'bag', status: 'OPEN', expiresAt: new Date(Date.now() + 1e8) };

describe('buyer requests', () => {
  it('creates a valid request and caps open ones', async () => {
    const { svc, prisma } = reqSvc();
    const r: any = await svc.create('b1', { crop: 'Maize', quantity: 20, unit: 'bag', location: 'Ibadan', maxPrice: 40000 });
    expect(r.quantity).toBe(20);
    await expect(svc.create('b1', { crop: 'Maize', quantity: 20, unit: 'bogus', location: 'Ibadan' })).rejects.toBeInstanceOf(BadRequestException);
    prisma.buyRequest.count.mockResolvedValue(5);
    await expect(svc.create('b1', { crop: 'Maize', quantity: 1, unit: 'bag', location: 'Ibadan' })).rejects.toThrow(/5 open/);
  });

  it('lets only verified farmers reply, notifies the buyer, and blocks repeats', async () => {
    const unverified = reqSvc({ id: 'f2', name: 'Bola', isAdmin: false, kycStatus: 'PENDING', accountType: 'FARMER' });
    await expect(unverified.svc.reply('f2', 'r1', { price: 100 })).rejects.toBeInstanceOf(ForbiddenException);
    const { svc, prisma, notifications } = reqSvc();
    prisma.buyRequest.findUnique.mockResolvedValue(openReq);
    await svc.reply('f1', 'r1', { price: 38000, message: 'Fresh stock' });
    expect(notifications.create).toHaveBeenCalledWith('b1', expect.stringContaining('₦38,000'), 'REQUEST_REPLY');
    prisma.buyRequestReply.create.mockRejectedValue({ code: 'P2002' });
    await expect(svc.reply('f1', 'r1', { price: 38000 })).rejects.toThrow(/already replied/);
  });

  it('will not let a farmer answer their own request or attach someone else\'s listing', async () => {
    const { svc, prisma } = reqSvc();
    prisma.buyRequest.findUnique.mockResolvedValue({ ...openReq, buyerId: 'f1' });
    await expect(svc.reply('f1', 'r1', { price: 5 })).rejects.toThrow(/own request/);
    prisma.buyRequest.findUnique.mockResolvedValue(openReq);
    prisma.product.findFirst.mockResolvedValue(null);
    await expect(svc.reply('f1', 'r1', { price: 5, productId: 'p9' })).rejects.toThrow(/not one of your/);
  });
});
