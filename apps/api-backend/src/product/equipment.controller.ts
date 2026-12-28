import { Body, Controller, Get, Post } from '@nestjs/common';
import { ProductService } from './product.service';
import { CurrentUser } from '../auth/current-user.decorator';

@Controller('equipment')
export class EquipmentController {
  constructor(private readonly productService: ProductService) {}

  @Get()
  async findAvailable() {
    return this.productService.findAllEquipment();
  }

  @Post()
  async create(@CurrentUser() userId: string, @Body() body: any) {
    return this.productService.createEquipment({ ...body, ownerId: userId });
  }
}
