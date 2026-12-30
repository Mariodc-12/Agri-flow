import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { NotificationModule } from '../notifications/notification.module';
import { BookingsAdminController, BookingsController } from './bookings.controller';
import { BookingsService } from './bookings.service';

@Module({
  imports: [PrismaModule, NotificationModule],
  controllers: [BookingsController, BookingsAdminController],
  providers: [BookingsService],
})
export class BookingsModule {}
