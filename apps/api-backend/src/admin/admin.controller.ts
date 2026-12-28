import { Body, Controller, Get, Post, Query } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { Public } from '../auth/public.decorator';
import { CurrentUser } from '../auth/current-user.decorator';
import { AuthService } from '../auth/auth.service';
import { AdminService } from './admin.service';

@Controller('admin')
export class AdminController {
  constructor(
    private readonly auth: AuthService,
    private readonly admin: AdminService,
  ) {}

  @Public()
  @Throttle({ default: { limit: 8, ttl: 60_000 } })
  @Post('auth/login')
  login(@Body() body: any) {
    return this.auth.loginAdmin(body);
  }

  @Get('overview')
  overview(@CurrentUser() adminId: string) {
    return this.admin.overview(adminId);
  }

  @Get('users')
  users(@CurrentUser() adminId: string, @Query('q') q?: string) {
    return this.admin.users(adminId, q);
  }

  @Get('listings')
  listings(@CurrentUser() adminId: string, @Query('q') q?: string) {
    return this.admin.listings(adminId, q);
  }

  @Get('machinery')
  machinery(@CurrentUser() adminId: string, @Query('q') q?: string) {
    return this.admin.machinery(adminId, q);
  }

  @Get('verifications')
  verifications(@CurrentUser() adminId: string, @Query('q') q?: string) {
    return this.admin.verifications(adminId, q);
  }

  @Get('transactions')
  transactions(@CurrentUser() adminId: string, @Query('q') q?: string) {
    return this.admin.transactions(adminId, q);
  }
}
