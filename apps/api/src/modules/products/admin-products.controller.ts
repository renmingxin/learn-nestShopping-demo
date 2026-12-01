/** /admin 路由显式串联认证和授权，管理端 UI 的显隐只用于导航。 */
import { Body, Controller, Get, Param, Patch, Post, Put, UseGuards } from '@nestjs/common';
import { AdminGuard } from '../auth/guards/admin.guard.js';
import { AuthGuard } from '../auth/guards/auth.guard.js';
import { AdjustStockDto, CreateProductDto, ProductFieldsDto } from './dto/admin-product.dto.js';
import { AdminProductsService } from './admin-products.service.js';

@Controller('admin/products')
@UseGuards(AuthGuard, AdminGuard)
export class AdminProductsController {
  /** 让管理路由只表达 HTTP 契约，由服务处理数据库写入。 */
  constructor(private readonly products: AdminProductsService) {}

  /** 包含下架条目，供管理员选中后编辑或重新上架。 */
  @Get()
  list() {
    return this.products.list();
  }

  /** 创建商品的初始资料和库存。 */
  @Post()
  create(@Body() input: CreateProductDto) {
    return this.products.create(input);
  }

  /** PUT 接收整组可编辑资料；库存用独立接口变更。 */
  @Put(':id')
  update(@Param('id') id: string, @Body() input: ProductFieldsDto) {
    return this.products.update(id, input);
  }

  /** PATCH 表达具备业务含义的增减库存操作。 */
  @Patch(':id/stock')
  adjustStock(@Param('id') id: string, @Body() input: AdjustStockDto) {
    return this.products.adjustStock(id, input.expectedStock, input.delta);
  }
}
