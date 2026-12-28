import { Module } from '@nestjs/common';
import { FarmerService } from './farmer.service';
import { FarmerController } from './farmer.controller';
import { NotificationModule } from '../notifications/notification.module';
import { SmsModule } from '../notifications/sms.module';

@Module({
  imports: [NotificationModule, SmsModule],
  controllers: [FarmerController],
  providers: [FarmerService],
})
export class FarmerModule {}
