import { Controller, Get, Post, Query, Body } from '@nestjs/common';
import { MarketService } from './market.service';
import { AuthService } from '../auth/auth.service';
import { CurrentUser } from '../auth/current-user.decorator';

@Controller('market')
export class MarketController {
  constructor(
    private readonly marketService: MarketService,
    private readonly auth: AuthService,
  ) {}

  @Get()
  findAll(@Query('location') location: string) {
    return this.marketService.getPricesByLocation(location);
  }

  // Admin/ops endpoint: set or update a curated reference price.
  // e.g. POST /market/admin/price { "crop": "Maize", "location": "OYO", "price": 480, "unit": "kg" }
  @Post('admin/price')
  async upsertPrice(
    @CurrentUser() adminId: string,
    @Body() body: { crop: string; location: string; price: number; unit: string },
  ) {
    await this.auth.requireAdmin(adminId);
    return this.marketService.upsertCuratedPrice(body);
  }
}