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

    await expect(service.create({ farmerId: 'farmer-1', crop: 'Maize', quantity: 10, price: 1500, unit: 'bags', location: 'Ibadan' })).resolves.toEqual(listing);
    expect(prisma.product.create).toHaveBeenCalled();
  });
  it('rejects zero or negative listing prices and quantities on the server', async () => {
    prisma.farmer.findUnique.mockResolvedValue({
      id: 'farmer-1', accountType: 'FARMER', isSuspended: false, isAdmin: false, kycStatus: 'VERIFIED',
    });
    const base = { farmerId: 'farmer-1', crop: 'Maize', quantity: 10, price: 1500, unit: 'bags', location: 'Ibadan' };
    await expect(service.create({ ...base, price: 0 })).rejects.toThrow('valid price');
    await expect(service.create({ ...base, price: -1 })).rejects.toThrow('valid price');
    await expect(service.create({ ...base, price: 1e12 })).rejects.toThrow('valid price');
    await expect(service.create({ ...base, quantity: -5 })).rejects.toThrow('valid quantity');
    await expect(service.create({ ...base, quantity: 0 })).rejects.toThrow('valid quantity');
    expect(prisma.product.create).not.toHaveBeenCalled();
  });

  it('rejects untrusted image URLs and more than five listing images', async () => {
    prisma.farmer.findUnique.mockResolvedValue({
      id: 'farmer-1', accountType: 'FARMER', isSuspended: false, isAdmin: false, kycStatus: 'VERIFIED',
    });
    const base = { farmerId: 'farmer-1', crop: 'Maize', quantity: 10, price: 1500, unit: 'bags', location: 'Ibadan' };
    await expect(service.create({ ...base, images: ['https://example.com/not-ours.jpg'] })).rejects.toThrow('Cloudinary');
    await expect(service.create({ ...base, images: Array(6).fill('https://res.cloudinary.com/demo/image/upload/sample.jpg') })).rejects.toThrow('Cloudinary');
    expect(prisma.product.create).not.toHaveBeenCalled();
  });

});
