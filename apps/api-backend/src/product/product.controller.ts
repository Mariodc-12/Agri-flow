import { Controller, Get, Post, Patch, Delete, Body, Param, Query } from '@nestjs/common';
import { ProductService } from './product.service';
import { CurrentUser } from '../auth/current-user.decorator';

@Controller('products')
export class ProductController {
  constructor(private readonly productService: ProductService) {}

  // 1. Create a new listing (Farmer side)
  @Post()
  async create(@CurrentUser() userId: string, @Body() body: any) {
    return this.productService.create({ ...body, farmerId: userId });
  }

  // 2. Fetch all available crops for the Marketplace
  @Get()
  async getAllProducts() {
    return this.productService.findAll();
  }

  // 3. Get products listed by a specific farmer
  @Get('my-listings/:userId')
  async getMyListings(@CurrentUser() uid: string, @Param('userId') _ignored: string) {
    return this.productService.getMyListings(uid);
  }

  // 4. Get deal history (offers + escrow transactions) for a user
  @Get('deals/:userId')
  async getMyDeals(@CurrentUser() uid: string, @Param('userId') _ignored: string) {
    return this.productService.getDeals(uid);
  }

  // 5. Buyer places an offer on a product (does NOT lock escrow yet)
  @Post(':id/commit')
  async makeOffer(
    @Param('id') productId: string,
    @CurrentUser() buyerId: string,
  ) {
    return this.productService.createOffer(productId, buyerId);
  }

  // 6. Farmer accepts a pending offer — locks escrow, rejects rivals
  @Patch('transactions/:id/accept')
  async acceptOffer(
    @Param('id') transactionId: string,
    @CurrentUser() farmerId: string,
  ) {
    return this.productService.acceptOffer(transactionId, farmerId);
  }

  // 7. Farmer rejects a pending offer
  @Patch('transactions/:id/reject')
  async rejectOffer(
    @Param('id') transactionId: string,
    @CurrentUser() farmerId: string,
  ) {
    return this.productService.rejectOffer(transactionId, farmerId);
  }

  @Patch('transactions/:id/cancel-unpaid')
  async cancelUnpaidOffer(@CurrentUser() userId: string, @Param('id') transactionId: string) {
    return this.productService.cancelUnpaidOffer(transactionId, userId);
  }

  // 8. Buyer confirms delivery, releases escrow funds to farmer
  @Patch('transactions/:id/complete')
  async completeTransaction(@CurrentUser() buyerId: string, @Param('id') transactionId: string) {
    return this.productService.completeTransaction(transactionId, buyerId);
  }

  // Buyer rates the seller after confirming delivery (1-5 stars, once per deal)
  @Post('transactions/:id/rate')
  async rate(@CurrentUser() buyerId: string, @Param('id') transactionId: string, @Body() body: any) {
    return this.productService.rateTransaction(transactionId, buyerId, body?.stars, body?.comment);
  }

  // 9. Farmer marks their own AVAILABLE listing as sold (e.g. sold offline)
  @Patch(':id/mark-sold')
  async markSold(
    @Param('id') productId: string,
    @CurrentUser() farmerId: string,
  ) {
    return this.productService.markAsSold(productId, farmerId);
  }

  // 10. Farmer removes their own AVAILABLE listing (deletes if no
  //     transaction history, otherwise soft-removes)
  @Delete(':id')
  async removeListing(
    @Param('id') productId: string,
    @CurrentUser() farmerId: string,
  ) {
    return this.productService.removeListing(productId, farmerId);
  }

  // 11. Founder's Revenue Dashboard (Admin only — verified server-side via isAdmin flag)
  @Get('admin/revenue')
  async getRevenue(@CurrentUser() adminId: string) {
    return this.productService.getStartupAnalytics(adminId);
  }

  // 12. Live activity feed for admin monitoring
  @Get('admin/activity')
  async getActivity(@CurrentUser() adminId: string) {
    return this.productService.getRecentActivity(adminId);
  }

  @Post('transactions/:id/delivery-date')
  setDeliveryDate(@Param('id') id: string, @CurrentUser() farmerId: string, @Body('date') date: string) {
    return this.productService.setDeliveryDate(id, farmerId, date);
  }

  @Post('transactions/:id/mark-delivered')
  markDelivered(@Param('id') id: string, @CurrentUser() farmerId: string) {
    return this.productService.markShipped(id, farmerId);
  }
}
