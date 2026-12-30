import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { FarmerModule } from './farmer/farmer.module';
import { PrismaModule } from './prisma/prisma.module';
import { MarketModule } from './market/market.module';
import { ProductModule } from './product/product.module';
import { AuthModule } from './auth/auth.module';
import { JwtAuthGuard } from './auth/auth.guard';
import { HealthController } from './health.controller';
import { AdminModule } from './admin/admin.module';
import { PaymentsModule } from './payments/payments.module';
import { SupportModule } from './support/support.module';
import { BookingsModule } from './bookings/bookings.module';
import { AlertsModule } from './alerts/alerts.module';
import { RequestsModule } from './requests/requests.module';

@Module({
  imports: [
    ThrottlerModule.forRoot([{ ttl: 60_000, limit: 120 }]),
    PrismaModule,
    AuthModule,
    FarmerModule,
    MarketModule,
    ProductModule,
    AdminModule,
    PaymentsModule,
    SupportModule,
    BookingsModule,
    AlertsModule,
    RequestsModule,
  ],
  controllers: [HealthController],
  providers: [
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useClass: JwtAuthGuard },
  ],
})
export class AppModule {}
