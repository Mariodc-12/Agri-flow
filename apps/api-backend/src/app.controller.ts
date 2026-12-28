import { Controller, Get, Post, Body, Param } from '@nestjs/common'; // 👈 Check 'Param' is here
import { AppService } from './app.service';

@Controller()
export class AppController {
  constructor(private readonly appService: AppService) {}

  @Get('health')
  health() {
    return { status: 'ok' };
  }

  @Post('register')
  async register(@Body() body: { name: string; location: string; phone: string }) {
    return this.appService.registerFarmer(body);
  }

  @Get('products')
  async getProducts() {
    return this.appService.getAllProducts();
  }

  // 🌽 Ensure this matches: /products/my-listings/:farmerId
  @Get('products/my-listings/:farmerId') 
  async getMyProducts(@Param('farmerId') farmerId: string) {
    console.log('Fetching for farmer:', farmerId);
    return this.appService.getFarmerProducts(farmerId);
  }
}