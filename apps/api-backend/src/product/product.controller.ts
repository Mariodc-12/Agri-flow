import { Controller, Get, Post, Patch, Delete, Body, Param, Query } from '@nestjs/common';
import { ProductService } from './product.service';

@Controller('products')
export class ProductController {
  constructor(private readonly productService: ProductService) {}

  // 1. Create a new listing (Farmer side)
  @Post()
  async create(@Body() body: any) {
    return this.productService.create(body);
  }

  // 2. Fetch all available crops for the Marketplace
  @Get()
  async getAllProducts() {
    return this.productService.findAll();
  }

  // 3. Get products listed by a specific farmer
  @Get('my-listings/:userId')
  async getMyListings(@Param('userId') userId: string) {
    return this.productService.getMyListings(userId);
  }

  // 4. Get deal history (offers + escrow transactions) for a user
  @Get('deals/:userId')
  async getMyDeals(@Param('userId') userId: string) {
    return this.productService.getDeals(userId);
  }

  // 5. Buyer places an offer on a product (does NOT lock escrow yet)
  @Post(':id/commit')
  async makeOffer(
    @Param('id') productId: string,
    @Body('buyerId') buyerId: string,
  ) {
    return this.productService.createOffer(productId, buyerId);
  }

  // 6. Farmer accepts a pending offer — locks escrow, rejects rivals
  @Patch('transactions/:id/accept')
  async acceptOffer(
    @Param('id') transactionId: string,
    @Body('farmerId') farmerId: string,
  ) {
    return this.productService.acceptOffer(transactionId, farmerId);
  }

  // 7. Farmer rejects a pending offer
  @Patch('transactions/:id/reject')
  async rejectOffer(
    @Param('id') transactionId: string,
    @Body('farmerId') farmerId: string,
  ) {
    return this.productService.rejectOffer(transactionId, farmerId);
  }

  // 8. Buyer confirms delivery, releases escrow funds to farmer
  @Patch('transactions/:id/complete')
  async completeTransaction(@Param('id') transactionId: string) {
    return this.productService.completeTransaction(transactionId);
  }

  // 9. Farmer marks their own AVAILABLE listing as sold (e.g. sold offline)
  @Patch(':id/mark-sold')
  async markSold(
    @Param('id') productId: string,
    @Body('farmerId') farmerId: string,
  ) {
    return this.productService.markAsSold(productId, farmerId);
  }

  // 10. Farmer removes their own AVAILABLE listing (deletes if no
  //     transaction history, otherwise soft-removes)
  @Delete(':id')
  async removeListing(
    @Param('id') productId: string,
    @Body('farmerId') farmerId: string,
  ) {
    return this.productService.removeListing(productId, farmerId);
  }

  // 11. Founder's Revenue Dashboard (Admin only — verified server-side via isAdmin flag)
  @Get('admin/revenue')
  async getRevenue(@Query('adminId') adminId: string) {
    return this.productService.getStartupAnalytics(adminId);
  }

  // 12. Live activity feed for admin monitoring
  @Get('admin/activity')
  async getActivity(@Query('adminId') adminId: string) {
    return this.productService.getRecentActivity(adminId);
  }
}