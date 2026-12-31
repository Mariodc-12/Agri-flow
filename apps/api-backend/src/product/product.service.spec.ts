import { ForbiddenException } from '@nestjs/common';
import { ProductService } from './product.service';
import { PrismaService } from '../prisma/prisma.service';
import { SmsService } from '../notifications/sms.service';
import { NotificationService } from '../notifications/notification.service';

describe('ProductService account permissions', () => {
  const prisma = {
    farmer: { findUnique: jest.fn() },
    product: { create: jest.fn(), findUnique: jest.fn() },
    buyer: { upsert: jest.fn() },
  };
  const sms = { sendSms: jest.fn() };
  const notifications = { create: jest.fn() };
  let service: ProductService;

  beforeEach(() => {
    jest.clearAllMocks();
    service = new ProductService(
      prisma as unknown as PrismaService,
      sms as unknown as SmsService,
      notifications as unknown as NotificationService,
      { sweepIfStale: jest.fn() } as any,
    );
  });

  it('does not allow a buyer-only account to publish produce', async () => {
    prisma.farmer.findUnique.mockResolvedValue({
      id: 'buyer-1', accountType: 'BUYER', isSuspended: false, kycStatus: 'VERIFIED',
    });

    await expect(service.create({ farmerId: 'buyer-1', crop: 'Maize' }))
      .rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.product.create).not.toHaveBeenCalled();
  });

  it('does not allow a farmer-only account to place a buyer offer', async () => {
    prisma.farmer.findUnique.mockResolvedValue({
      id: 'farmer-1', accountType: 'FARMER', isSuspended: false,
    });

    await expect(service.createOffer('product-1', 'farmer-1'))
      .rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.product.findUnique).not.toHaveBeenCalled();
  });

  it('allows a verified farmer account to create a listing', async () => {
    const farmer = { id: 'farmer-1', accountType: 'FARMER', isSuspended: false, isAdmin: false, kycStatus: 'VERIFIED' };
    const listing = { id: 'product-1', crop: 'Maize', farmerId: 'farmer-1' };
    prisma.farmer.findUnique.mockResolvedValue(farmer);
    prisma.product.create.mockResolvedValue(listing);

    await expect(service.create({ farmerId: 'farmer-1', crop: 'Maize', quantity: 5, price: 1000, unit: 'bags', location: 'Ibadan' })).resolves.toEqual(listing);
    expect(prisma.product.create).toHaveBeenCalled();
  });
});
