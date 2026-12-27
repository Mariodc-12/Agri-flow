import { Controller, Post, Patch, Body, NotFoundException, Get, Param } from '@nestjs/common';
import { FarmerService } from './farmer.service';

@Controller('farmer')
export class FarmerController {
  constructor(private readonly farmerService: FarmerService) {}

  @Post('register')
  async register(@Body() body: { name: string; phone: string; location: string }) {
    return this.farmerService.create(body);
  }

  @Post('login')
  async login(@Body('phone') phone: string) {
    const farmer = await this.farmerService.findByPhone(phone);
    if (!farmer) {
      throw new NotFoundException('User not found');
    }
    return farmer;
  }

  @Get(':id')
  async getProfile(@Param('id') id: string) {
    return this.farmerService.findOne(id);
  }

  // Edit profile — name and location only. Phone stays fixed since it's
  // the login identifier.
  @Patch(':id')
  async updateProfile(
    @Param('id') id: string,
    @Body() body: { name?: string; location?: string },
  ) {
    return this.farmerService.updateProfile(id, body);
  }
}