import { Module } from '@nestjs/common';
import { FarmerModule } from './farmer/farmer.module';
import { PrismaModule } from './prisma/prisma.module';
import { MarketModule } from './market/market.module';
import { ProductModule } from './product/product.module'; // ADD THIS

@Module({
  imports: [
    PrismaModule, 
    FarmerModule, 
    MarketModule, 
    ProductModule // ADD THIS
  ],
})
export class AppModule {}