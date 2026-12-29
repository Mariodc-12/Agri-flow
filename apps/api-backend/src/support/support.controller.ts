import { Body, Controller, Get, Param, Post } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { CurrentUser } from '../auth/current-user.decorator';
import { SupportService } from './support.service';

@Controller('support')
export class SupportController {
  constructor(private readonly support: SupportService) {}

  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Post()
  create(@CurrentUser() userId: string, @Body() body: any) {
    return this.support.create(userId, body);
  }

  @Get('mine')
  mine(@CurrentUser() userId: string) {
    return this.support.mine(userId);
  }
}

@Controller('admin/support')
export class SupportAdminController {
  constructor(private readonly support: SupportService) {}

  @Get()
  list(@CurrentUser() adminId: string) {
    return this.support.adminList(adminId);
  }

  @Post(':id/resolve')
  resolve(@CurrentUser() adminId: string, @Param('id') id: string, @Body('note') note: string) {
    return this.support.adminResolve(adminId, id, note);
  }
}
