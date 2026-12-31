import { Module, Global } from '@nestjs/common';
import { PrismaService } from './prisma.service';
import { HousekeepingService } from './housekeeping.service';

@Global() // This makes it available to FarmerModule automatically
@Module({
  providers: [PrismaService, HousekeepingService],
  exports: [PrismaService],
})
export class PrismaModule {}