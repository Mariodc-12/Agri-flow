import { Body, Controller, Get, Post, Query } from '@nestjs/common';
import { ProductService } from './product.service';
import { CurrentUser } from '../auth/current-user.decorator';

@Controller('equipment')
export class EquipmentController {
  constructor(private readonly productService: ProductService) {}

  @Get()
  async findAvailable(@Query('limit') limit?: string, @Query('offset') offset?: string) {
    return this.productService.findAllEquipment(limit, offset);
  }

  @Post()
  async create(@CurrentUser() userId: string, @Body() body: any) {
    return this.productService.createEquipment({ ...body, ownerId: userId });
  }
}
