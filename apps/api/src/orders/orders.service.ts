/** 订单服务组织并发安全的结账工作流。库存、订单和购物车通过同一事务提交。 */
import { BadRequestException, ConflictException, Injectable } from '@nestjs/common';
import type { Order } from '@shop/contracts';
import { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../db/prisma.service.js';
import { serializable } from '../db/transaction.js';
import type { CheckoutDto } from './checkout.dto.js';
import { orderItems, toOrderView, type OrderWithItems } from './order-view.js';

@Injectable()
export class OrdersService {
  /** 同一个 API 进程的所有订单请求共享 Prisma 连接池。 */
  constructor(private readonly db: PrismaService) {}

  /** 同一用户用同一个键重试时复用原订单，使断线重试不会再扣一次库存。 */
  async checkout(userId: string, input: CheckoutDto): Promise<Order> {
    const where = { userId_requestId: { userId, requestId: input.requestId } };
    try {
      return await serializable(this.db, async (tx) => {
        const existing = await tx.order.findUnique({ where, include: orderItems });
        if (existing) return this.reuseOrder(existing, input);

        const cart = await tx.cartItem.findMany({
          where: { userId },
          include: { product: true },
          orderBy: { productId: 'asc' },
        });
        if (!cart.length) throw new BadRequestException('购物车为空。');

        const items = cart.map(({ product, quantity }) => ({
          productId: product.id, productName: product.name, priceCents: product.priceCents, quantity,
        }));
        const totalCents = items.reduce((total, item) => total + item.priceCents * item.quantity, 0);
        if (totalCents > 2_147_483_647) throw new BadRequestException('订单金额超出单笔上限。');

        // 更新条件与扣减由数据库在一条语句执行。各事务按相同顺序锁商品。
        for (const item of items) {
          const result = await tx.product.updateMany({
            where: { id: item.productId, active: true, stock: { gte: item.quantity } },
            data: { stock: { decrement: item.quantity } },
          });
          if (result.count !== 1) throw new ConflictException(item.productName + ' 库存不足或已下架。');
        }

        const created = await tx.order.create({
          data: { ...input, userId, totalCents, items: { create: items } },
          include: orderItems,
        });
        await tx.cartItem.deleteMany({ where: { userId } });
        return toOrderView(created);
      });
    } catch (error) {
      // 两个并发请求可能同时读到空键，唯一索引保证最终只留下一张订单。
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        const existing = await this.db.order.findUnique({ where, include: orderItems });
        if (existing) return this.reuseOrder(existing, input);
      }
      throw error;
    }
  }

  /** 同一个重试键只代表一次表单意图，修改收件信息时由调用者生成新键。 */
  private reuseOrder(existing: OrderWithItems, input: CheckoutDto): Order {
    if (existing.recipient !== input.recipient || existing.phone !== input.phone || existing.address !== input.address) {
      throw new ConflictException('这个请求键已经用于另一组收货信息。');
    }
    return toOrderView(existing);
  }
}
