/** 根模块是 Nest 依赖图的入口。在这里能看到应用由哪些业务模块组成。 */
import { Module } from '@nestjs/common';
import { AuthModule } from './modules/auth/auth.module.js';
import { CartModule } from './modules/cart/cart.module.js';
import { HealthModule } from './modules/health/health.module.js';
import { OrdersModule } from './modules/orders/orders.module.js';
import { ProductsModule } from './modules/products/products.module.js';

@Module({
  imports: [ProductsModule, AuthModule, CartModule, OrdersModule, HealthModule],
})
export class AppModule {}
