import { Module } from '@nestjs/common';
import { FarmerService } from './farmer.service';
import { FarmerController } from './farmer.controller';
import { PrismaModule } from '../prisma/prisma.module'; // Import this

@Module({
  imports: [PrismaModule], // Add this line
  controllers: [FarmerController],
  providers: [FarmerService],
})
export class FarmerModule {}