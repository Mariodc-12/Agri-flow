import { Body, Controller, Delete, Get, Param, Patch, Post, Query, Res, StreamableFile } from '@nestjs/common';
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


  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @Get('verifications/:id/document')
  async verificationDocument(
    @CurrentUser() adminId: string,
    @Param('id') id: string,
    @Res({ passthrough: true }) res: any,
  ) {
    const { buffer, contentType } = await this.admin.verificationDocument(adminId, id);
    res.set({ 'Content-Type': contentType, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
    return new StreamableFile(buffer);
  }

  @Patch('users/:id/suspend')
  suspendUser(@CurrentUser() adminId: string, @Param('id') id: string, @Body('reason') reason?: string) {
    return this.admin.suspendUser(adminId, id, reason);
  }

  @Patch('users/:id/reinstate')
  reinstateUser(@CurrentUser() adminId: string, @Param('id') id: string) {
    return this.admin.reinstateUser(adminId, id);
  }

  @Delete('listings/:id')
  removeListing(@CurrentUser() adminId: string, @Param('id') id: string, @Body('reason') reason?: string) {
    return this.admin.removeListing(adminId, id, reason);
  }

  @Get('audit-logs')
  auditLogs(@CurrentUser() adminId: string, @Query('limit') limit?: string) {
    return this.admin.auditLogs(adminId, Number(limit) || 100);
  }

  @Get('transactions')
  transactions(@CurrentUser() adminId: string, @Query('q') q?: string) {
    return this.admin.transactions(adminId, q);
  }
}
