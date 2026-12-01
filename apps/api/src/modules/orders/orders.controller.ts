/** 订单路由从认证上下文取用户，防止客户端指定其它账户创建订单。 */
import { Body, Controller, Get, HttpCode, Param, Post, UseGuards } from '@nestjs/common';
import { AuthGuard } from '../auth/guards/auth.guard.js';
import { CurrentUserId } from '../auth/decorators/current-user-id.decorator.js';
import { CheckoutDto } from './dto/checkout.dto.js';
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

  /** 订单列表只用 JWT 身份作为查询条件。 */
  @Get()
  list(@CurrentUserId() userId: string) {
    return this.orders.list(userId);
  }

  /** 从正向路径选择订单，所有权留给查询条件验证。 */
  @Get(':id')
  detail(@CurrentUserId() userId: string, @Param('id') id: string) {
    return this.orders.detail(userId, id);
  }

  /** 模拟支付是一种业务动作，响应是更新后的订单。 */
  @Post(':id/pay')
  @HttpCode(200)
  pay(@CurrentUserId() userId: string, @Param('id') id: string) {
    return this.orders.transition(userId, id, 'PAID');
  }

  /** 取消时在同一个事务里归还库存。 */
  @Post(':id/cancel')
  @HttpCode(200)
  cancel(@CurrentUserId() userId: string, @Param('id') id: string) {
    return this.orders.transition(userId, id, 'CANCELLED');
  }
}
