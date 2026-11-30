/** 根模块是 Nest 依赖图的入口。在这里能看到应用由哪些业务模块组成。 */
import { Module } from '@nestjs/common';
import { HealthController } from './health.controller.js';
import { ProductsModule } from './products/products.module.js';
import { AuthModule } from './auth/auth.module.js';
import { CartModule } from './cart/cart.module.js';
import { OrdersModule } from './orders/orders.module.js';

@Module({
  imports: [ProductsModule, AuthModule, CartModule, OrdersModule],
  controllers: [HealthController],
})
export class AppModule {}
