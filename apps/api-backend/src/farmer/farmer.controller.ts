import { Body, Controller, Delete, ForbiddenException, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { FarmerService } from './farmer.service';
import { PhoneVerificationService } from '../auth/phone-verification.service';
import { AuthService } from '../auth/auth.service';
import { Public } from '../auth/public.decorator';
import { CurrentUser } from '../auth/current-user.decorator';

@Controller('farmer')
export class FarmerController {
  constructor(
    private readonly farmerService: FarmerService,
    private readonly auth: AuthService,
    private readonly phoneVerification: PhoneVerificationService,
  ) {}

  @Public()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('register')
  register(@Body() body: any) {
    return this.auth.register(body);
  }

  @Public()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('login')
  login(@Body() body: any) {
    return this.auth.login(body);
  }

  @Public()
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Post('password/forgot')
  requestPasswordReset(@Body() body: any) {
    return this.auth.requestPasswordReset(body);
  }

  @Public()
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Post('password/reset')
  resetPassword(@Body() body: any) {
    return this.auth.resetPassword(body);
  }

  @Public()
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Post('phone/send-code')
  sendPhoneCode(@Body('phone') phone: string) {
    return this.phoneVerification.sendCode(phone);
  }

  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('avatar/upload-ticket')
  createAvatarUploadTicket(@CurrentUser() userId: string) {
    return this.farmerService.createAvatarUploadTicket(userId);
  }

  @Patch('avatar')
  setAvatar(@CurrentUser() userId: string, @Body('publicId') publicId: string) {
    return this.farmerService.setAvatar(userId, publicId);
  }

  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Delete('me')
  deleteMe(@CurrentUser() userId: string, @Body('password') password: string) {
    return this.farmerService.deleteOwnAccount(userId, password);
  }

  @Delete('avatar')
  removeAvatar(@CurrentUser() userId: string) {
    return this.farmerService.removeAvatar(userId);
  }

  @Patch('bank')
  setBank(@CurrentUser() userId: string, @Body() body: any) {
    return this.farmerService.setBankDetails(userId, body);
  }

  @Patch('password')
  changePassword(@CurrentUser() userId: string, @Body() body: any) {
    return this.auth.changePassword(userId, body);
  }

  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Post('kyc/upload-ticket')
  createKycUploadTicket(@CurrentUser() userId: string) {
    return this.farmerService.createKycUploadTicket(userId);
  }

  @Post('kyc')
  submitKyc(@CurrentUser() userId: string, @Body() body: any) {
    return this.farmerService.submitKyc(userId, body);
  }

  // --- Admin: KYC review (routes declared before ':id' so they are not shadowed) ---
  @Get('admin/list')
  adminList(@CurrentUser() adminId: string, @Query('status') status?: string, @Query('q') q?: string) {
    return this.farmerService.adminList(adminId, status, q);
  }

  @Patch('admin/:id/verify')
  verify(@CurrentUser() adminId: string, @Param('id') id: string) {
    return this.farmerService.verify(adminId, id);
  }

  @Patch('admin/:id/manual-verify')
  manualVerify(@CurrentUser() adminId: string, @Param('id') id: string, @Body('note') note?: string) {
    return this.farmerService.manualVerify(adminId, id, note);
  }

  @Patch('admin/:id/unverify')
  unverify(@CurrentUser() adminId: string, @Param('id') id: string) {
    return this.farmerService.unverify(adminId, id);
  }

  @Patch('admin/:id/reject')
  reject(@CurrentUser() adminId: string, @Param('id') id: string, @Body('note') note?: string) {
    return this.farmerService.reject(adminId, id, note);
  }

  @Get('me/dashboard')
  dashboard(@CurrentUser() userId: string) {
    return this.farmerService.dashboard(userId);
  }

  @Get(':id')
  async getProfile(@CurrentUser() userId: string, @Param('id') id: string) {
    if (id !== userId) throw new ForbiddenException('You can only view your own profile.');
    return this.farmerService.findOne(id);
  }

  @Patch(':id')
  async updateProfile(
    @CurrentUser() userId: string,
    @Param('id') id: string,
    @Body() body: { name?: string; location?: string },
  ) {
    if (id !== userId) throw new ForbiddenException('You can only edit your own profile.');
    return this.farmerService.updateProfile(id, body);
  }
}
