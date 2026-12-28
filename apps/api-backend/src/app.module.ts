import { Module } from '@nestjs/common';
import { FarmerModule } from './farmer/farmer.module';
import { PrismaModule } from './prisma/prisma.module';
import { MarketModule } from './market/market.module';
import { ProductModule } from './product/product.module';
import { HealthController } from './health.controller';

@Module({
  imports: [
    PrismaModule, 
    FarmerModule, 
    MarketModule, 
    ProductModule,
  ],
  controllers: [HealthController],
})
export class AppModule {}