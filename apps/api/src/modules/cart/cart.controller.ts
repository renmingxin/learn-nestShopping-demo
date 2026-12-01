/** 把整组购物车路由交给同一个认证 Guard，调用者身份来自令牌。 */
import { Body, Controller, Delete, Get, Param, Put, UseGuards } from '@nestjs/common';
import { AuthGuard } from '../auth/guards/auth.guard.js';
import { CurrentUserId } from '../auth/decorators/current-user-id.decorator.js';
import { SetQuantityDto } from './dto/set-quantity.dto.js';
import { CartService } from './cart.service.js';

@Controller('cart')
@UseGuards(AuthGuard)
export class CartController {
  /** 由 Nest 构造控制器，持有默认单例的业务服务。 */
  constructor(private readonly cart: CartService) {}

  /** 获取当前用户的购物车及临时总价。 */
  @Get()
  getCart(@CurrentUserId() userId: string) {
    return this.cart.getCart(userId);
  }

  /** PUT 资源表达「这件商品的数量是 N」，便于客户端重试。 */
  @Put('items/:productId')
  setItem(
    @CurrentUserId() userId: string,
    @Param('productId') productId: string,
    @Body() input: SetQuantityDto,
  ) {
    return this.cart.setItem(userId, productId, input.quantity);
  }

  /** 数量归零通过 DELETE 表达，因此数量 DTO 始终保持正整数。 */
  @Delete('items/:productId')
  removeItem(@CurrentUserId() userId: string, @Param('productId') productId: string) {
    return this.cart.removeItem(userId, productId);
  }
}
