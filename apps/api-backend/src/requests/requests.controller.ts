import { Body, Controller, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { CurrentUser } from '../auth/current-user.decorator';
import { RequestsService } from './requests.service';

@Controller('requests')
export class RequestsController {
  constructor(private readonly requests: RequestsService) {}

  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post()
  create(@CurrentUser() userId: string, @Body() body: any) {
    return this.requests.create(userId, body);
  }

  @Get('open')
  open(@CurrentUser() userId: string, @Query('crop') crop?: string) {
    return this.requests.open(userId, crop);
  }

  @Get('mine')
  mine(@CurrentUser() userId: string) {
    return this.requests.mine(userId);
  }

  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @Post(':id/reply')
  reply(@CurrentUser() userId: string, @Param('id') id: string, @Body() body: any) {
    return this.requests.reply(userId, id, body);
  }

  @Patch(':id/close')
  close(@CurrentUser() userId: string, @Param('id') id: string) {
    return this.requests.close(userId, id);
  }
}
