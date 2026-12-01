/** 购物车模块组合数据库、认证与自己的业务入口。 */
import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { DatabaseModule } from '../../database/database.module.js';
import { CartController } from './cart.controller.js';
import { CartService } from './cart.service.js';

@Module({ imports: [DatabaseModule, AuthModule], controllers: [CartController], providers: [CartService] })
export class CartModule {}
