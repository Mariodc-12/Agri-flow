import { Body, Controller, Get, Param, Patch, Post } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { CurrentUser } from '../auth/current-user.decorator';
import { BookingsService } from './bookings.service';

@Controller('bookings')
export class BookingsController {
  constructor(private readonly bookings: BookingsService) {}

  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post()
  create(@CurrentUser() userId: string, @Body() body: any) {
    return this.bookings.create(userId, body);
  }

  @Get('mine')
  mine(@CurrentUser() userId: string) {
    return this.bookings.mine(userId);
  }

  @Get('equipment/:id/busy')
  busy(@Param('id') id: string) {
    return this.bookings.busy(id);
  }

  @Patch(':id/approve')
  approve(@CurrentUser() userId: string, @Param('id') id: string) {
    return this.bookings.approve(userId, id);
  }

  @Patch(':id/decline')
  decline(@CurrentUser() userId: string, @Param('id') id: string, @Body('reason') reason: string) {
    return this.bookings.decline(userId, id, reason);
  }

  @Patch(':id/cancel')
  cancel(@CurrentUser() userId: string, @Param('id') id: string) {
    return this.bookings.cancel(userId, id);
  }

  @Patch(':id/complete')
  complete(@CurrentUser() userId: string, @Param('id') id: string) {
    return this.bookings.complete(userId, id);
  }
}

@Controller('admin/bookings')
export class BookingsAdminController {
  constructor(private readonly bookings: BookingsService) {}

  @Get()
  list(@CurrentUser() adminId: string) {
    return this.bookings.adminList(adminId);
  }
}
