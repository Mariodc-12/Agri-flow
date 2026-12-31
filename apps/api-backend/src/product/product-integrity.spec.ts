import { BadRequestException } from '@nestjs/common';
import { ProductService } from './product.service';

describe('ProductService integrity guards', () => {
  const offer = {
    id: 'offer-1',
    productId: 'product-1',
    farmerId: 'farmer-1',
    buyerId: 'buyer-1',
    status: 'PENDING',
    offerBy: 'BUYER',
    totalAmount: 1200,
    product: { id: 'product-1', crop: 'Maize', status: 'AVAILABLE' },
    buyer: { id: 'buyer-1', phone: '+2348000000000' },
  };
  const make = (productClaimCount: number) => {
    const tx: any = {
      transaction: {
        findUnique: jest.fn().mockResolvedValue(offer),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
        findMany: jest.fn().mockResolvedValue([]),
      },
      product: { updateMany: jest.fn().mockResolvedValue({ count: productClaimCount }) },
    };
    const prisma: any = { $transaction: jest.fn(async (callback: any) => callback(tx)) };
    const sms: any = { sendSms: jest.fn().mockResolvedValue(undefined) };
    const notifications: any = { create: jest.fn().mockResolvedValue(undefined) };
    const service = new ProductService(prisma, sms, notifications, { sweepIfStale: jest.fn() } as any);
    return { service, prisma, tx, sms, notifications };
  };

  it('allows only the request that atomically claims an available product', async () => {
    const { service, tx } = make(0);
    await expect(service.acceptOffer('offer-1', 'farmer-1')).rejects.toBeInstanceOf(BadRequestException);
    expect(tx.product.updateMany).toHaveBeenCalledWith({
      where: { id: 'product-1', status: 'AVAILABLE' },
      data: { status: 'RESERVED_AWAITING_PAYMENT' },
    });
    expect(tx.transaction.updateMany).not.toHaveBeenCalled();
  });

  it('does not send acceptance notifications when the transaction cannot claim the product', async () => {
    const { service, sms, notifications } = make(0);
    await expect(service.acceptOffer('offer-1', 'farmer-1')).rejects.toThrow('already been committed');
    expect(sms.sendSms).not.toHaveBeenCalled();
    expect(notifications.create).not.toHaveBeenCalled();
  });
});
