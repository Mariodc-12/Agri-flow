import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { NotificationModule } from '../notifications/notification.module';
import { SmsModule } from '../notifications/sms.module';
import { PaymentsController, PaymentsAdminController } from './payments.controller';
import { PaymentsService } from './payments.service';
import { PayoutSweeper } from './payout-sweeper';

@Module({
  imports: [PrismaModule, NotificationModule, SmsModule],
  controllers: [PaymentsController, PaymentsAdminController],
  providers: [PaymentsService, PayoutSweeper],
})
export class PaymentsModule {}
