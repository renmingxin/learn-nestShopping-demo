/** 订单路由从认证上下文取用户，防止客户端指定其它账户创建订单。 */
import { Body, Controller, Post, UseGuards } from '@nestjs/common';
import { AuthGuard } from '../auth/auth.guard.js';
import { CurrentUserId } from '../auth/current-user-id.js';
import { CheckoutDto } from './checkout.dto.js';
import { OrdersService } from './orders.service.js';

@Controller('orders')
@UseGuards(AuthGuard)
export class OrdersController {
  /** 共用模块中的订单服务。 */
  constructor(private readonly orders: OrdersService) {}

  /** 结账创建订单。请求体不接收价格和用户 ID。 */
  @Post()
  checkout(@CurrentUserId() userId: string, @Body() input: CheckoutDto) {
    return this.orders.checkout(userId, input);
  }
}
