/** 公开商品路由把路径参数交给 Service，数据库可见性规则集中在查询层。 */
import { Controller, Get, Param } from '@nestjs/common';
import { ProductsService } from './products.service.js';

@Controller('products')
export class ProductsController {
  /** Nest 从模块的 providers 找到同一个商品服务。 */
  constructor(private readonly products: ProductsService) {}

  /** 商品列表是公开入口，来访者可直接浏览。 */
  @Get()
  list() {
    return this.products.list();
  }

  /** 明确命名 slug 参数，使路径与传给 Service 的数据对应。 */
  @Get(':slug')
  detail(@Param('slug') slug: string) {
    return this.products.detail(slug);
  }
}
