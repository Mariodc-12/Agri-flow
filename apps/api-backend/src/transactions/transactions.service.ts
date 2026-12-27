import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service'; // Adjust path if needed

@Injectable()
export class TransactionsService {
  constructor(private prisma: PrismaService) {}

  async commitToBuy(productId: string, buyerId: string) {
    return await this.prisma.$transaction(async (tx) => {
      // 1. Get product & check availability
      const product = await tx.product.findUnique({
        where: { id: productId },
        include: { farmer: true }
      });

      if (!product || product.status !== 'AVAILABLE') {
        throw new NotFoundException('Product is no longer available');
      }

      // 2. Calculate your 3% Profit
      const serviceFee = product.price * 0.03;

      // 3. Create the Escrow Record
      const transaction = await tx.transaction.create({
        data: {
          productId,
          buyerId,
          farmerId: product.farmerId,
          totalAmount: product.price,
          serviceFee: serviceFee, // Your revenue
          status: 'LOCKED',
        },
      });

      // 4. Mark product as PENDING
      await tx.product.update({
        where: { id: productId },
        data: { status: 'PENDING_DELIVERY' },
      });

      // 5. TODO: Trigger Termii SMS here to product.farmer.phone
      
      return transaction;
    });
  }
}