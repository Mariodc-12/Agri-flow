import { Module } from '@nestjs/common';
import { ProductController } from './product.controller';
import { ProductService } from './product.service';
import { PrismaModule } from '../prisma/prisma.module';
import { SmsModule } from '../notifications/sms.module';
import { NotificationModule } from '../notifications/notification.module';

@Module({
  imports: [PrismaModule, SmsModule, NotificationModule],
  controllers: [ProductController],
  providers: [ProductService],
})
export class ProductModule {}
