import { Controller, Get, Post, Query, Body } from '@nestjs/common';
import { MarketService } from './market.service';

@Controller('market')
export class MarketController {
  constructor(private readonly marketService: MarketService) {}

  @Get()
  findAll(@Query('location') location: string) {
    return this.marketService.getPricesByLocation(location);
  }

  // Admin/ops endpoint: set or update a curated reference price.
  // e.g. POST /market/admin/price { "crop": "Maize", "location": "OYO", "price": 480, "unit": "kg" }
  // NOTE: not authenticated yet — lock this down once real auth exists.
  @Post('admin/price')
  upsertPrice(
    @Body() body: { crop: string; location: string; price: number; unit: string },
  ) {
    return this.marketService.upsertCuratedPrice(body);
  }
}