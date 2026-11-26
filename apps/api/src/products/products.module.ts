/** 商品模块将商品路由与查询逻辑放在同一条业务边界内。 */
import { Module } from '@nestjs/common';
import { DatabaseModule } from '../db/database.module.js';
import { ProductsController } from './products.controller.js';
import { ProductsService } from './products.service.js';

@Module({ imports: [DatabaseModule], controllers: [ProductsController], providers: [ProductsService] })
export class ProductsModule {}
