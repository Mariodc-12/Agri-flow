import { Body, Controller, Get, Post } from '@nestjs/common';
import { ProductService } from './product.service';

@Controller('equipment')
export class EquipmentController {
  constructor(private readonly productService: ProductService) {}

  @Get()
  async findAvailable() {
    return this.productService.findAllEquipment();
  }

  @Post()
  async create(@Body() body: any) {
    return this.productService.createEquipment(body);
  }
}
