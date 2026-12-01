/** 购物车是用户与商品之间的关系。所有操作把用户 ID 写进查询条件。 */
import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { Cart } from '@shop/contracts';
import { PrismaService } from '../../database/prisma.service.js';
import { runSerializableTransaction } from '../../database/transaction.js';

@Injectable()
export class CartService {
  /** 共享 Prisma 连接，查询和关系加载都从同一个服务发出。 */
  constructor(private readonly db: PrismaService) {}

  /** 购物车跟随当前商品价格和库存，下架时仍能看见旧条目并移除。 */
  async getCart(userId: string): Promise<Cart> {
    const rows = await this.db.cartItem.findMany({
      where: { userId },
      include: { product: true },
      orderBy: { productId: 'asc' },
    });
    const items = rows.map(({ product, quantity }) => ({
      productId: product.id,
      name: product.name,
      priceCents: product.priceCents,
      active: product.active,
      stock: product.stock,
      quantity,
    }));
    const totalCents = items.reduce(
      (total, item) => total + item.priceCents * item.quantity,
      0,
    );
    return { items, totalCents };
  }

  /** 数据库用联合主键选择创建或更新；库存试算只说明写入当下可买。 */
  async setItem(userId: string, productId: string, quantity: number) {
    await runSerializableTransaction(this.db, async (tx) => {
      const product = await tx.product.findUnique({
        where: { id: productId, active: true },
      });
      if (!product) throw new NotFoundException('商品不存在或已下架。');
      if (quantity > product.stock)
        throw new ConflictException('商品库存不足。');

      await tx.cartItem.upsert({
        where: { userId_productId: { userId, productId } },
        create: { userId, productId, quantity },
        update: { quantity },
      });
    });
    return this.getCart(userId);
  }

  /** 删除 0 行视为成功，同一条移除请求可以重试。 */
  async removeItem(userId: string, productId: string) {
    await runSerializableTransaction(this.db, (tx) =>
      tx.cartItem.deleteMany({ where: { userId, productId } }),
    );
    return this.getCart(userId);
  }
}
