import { Module } from '@nestjs/common';
import { ProductController } from './product.controller';
import { EquipmentController } from './equipment.controller';
import { ProductService } from './product.service';
import { ReservationExpiryService } from './reservation-expiry.service';
import { DeliveryReminderService } from './delivery-reminder.service';
import { PrismaModule } from '../prisma/prisma.module';
import { SmsModule } from '../notifications/sms.module';
import { AlertsModule } from '../alerts/alerts.module';
import { NotificationModule } from '../notifications/notification.module';

@Module({
  imports: [PrismaModule, SmsModule, NotificationModule, AlertsModule],
  controllers: [ProductController, EquipmentController],
  providers: [ProductService, ReservationExpiryService, DeliveryReminderService],
})
export class ProductModule {}
