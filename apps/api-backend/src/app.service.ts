import { Injectable } from '@nestjs/common';
import { PrismaService } from './prisma/prisma.service';

@Injectable()
export class AppService {
  constructor(private prisma: PrismaService) {}

  getPrices() {
    return [
      { id: '1', name: 'Maize', price: 450, change: '+5%' },
      { id: '2', name: 'Cocoa', price: 1200, change: '-2%' },
    ];
  }

  async registerFarmer(data: { name: string; location: string; phone: string }) {
    return this.prisma.farmer.upsert({
      where: { phone: data.phone },
      update: { name: data.name, location: data.location },
      create: { name: data.name, location: data.location, phone: data.phone },
    });
  }

  // 1. Fetch ALL products for the Marketplace
  async getAllProducts() {
    return this.prisma.product.findMany({
      include: {
        farmer: true,
      },
      orderBy: {
        createdAt: 'desc',
      },
    });
  }

  // 2. Create a new listing in the database
  async createProduct(data: { 
    crop: string; 
    quantity: number; 
    unit: string; 
    price: number; 
    location: string; 
    farmerId: string 
  }) {
    return this.prisma.product.create({
      data: {
        crop: data.crop,
        quantity: data.quantity,
        unit: data.unit,
        price: data.price,
        location: data.location,
        farmerId: data.farmerId,
      },
    });
  }

  // 3. Get listings for a specific farmer's Profile
  async getFarmerProducts(farmerId: string) {
    return this.prisma.product.findMany({
      where: {
        farmerId: farmerId,
      },
      orderBy: {
        createdAt: 'desc',
      },
    });
  }
}