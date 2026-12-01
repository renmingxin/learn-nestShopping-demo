/** 订单域导入数据库与认证，把库存事务封装在自己的业务服务中。 */
import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { DatabaseModule } from '../../database/database.module.js';
import { OrdersController } from './orders.controller.js';
import { OrdersService } from './orders.service.js';

@Module({ imports: [DatabaseModule, AuthModule], controllers: [OrdersController], providers: [OrdersService] })
export class OrdersModule {}
