import { Injectable, InternalServerErrorException, ConflictException, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
@Injectable()
export class FarmerService {
  constructor(private prisma: PrismaService) {}
  async create(data: { name: string; phone: string; location: string }) {
    try {
      return await this.prisma.farmer.create({
        data: {
          name: data.name,
          phone: data.phone,
          location: data.location,
        },
      });
    } catch (error: any) {
      // P2002 is Prisma's code for "Unique constraint failed"
      if (error.code === 'P2002') {
        throw new ConflictException('This phone number is already registered.');
      }
      throw new InternalServerErrorException(error.message);
    }
  }
  async findByPhone(phone: string) {
    return this.prisma.farmer.findUnique({
      where: { phone },
    });
  }
  async findOne(id: string) {
    return this.prisma.farmer.findUnique({
      where: { id },
    });
  }

  // Edit profile — name and location only.
  async updateProfile(id: string, data: { name?: string; location?: string }) {
    const farmer = await this.prisma.farmer.findUnique({ where: { id } });
    if (!farmer) {
      throw new NotFoundException('Farmer not found');
    }

    return this.prisma.farmer.update({
      where: { id },
      data: {
        ...(data.name !== undefined ? { name: data.name } : {}),
        ...(data.location !== undefined ? { location: data.location } : {}),
      },
    });
  }
}