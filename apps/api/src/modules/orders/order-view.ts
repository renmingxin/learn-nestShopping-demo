/** 订单入库字段与 API 返回形状分开，让请求键和数据库内部列留在后端。 */
import type { Order } from '@shop/contracts';
import type { Prisma } from '../../generated/prisma/client.js';

export const orderItems = {
  items: { orderBy: { productId: 'asc' } },
} as const satisfies Prisma.OrderInclude;

export type OrderWithItems = Prisma.OrderGetPayload<{ include: typeof orderItems }>;

/** 用保存的明细快照拼装详情，历史订单可重现当时看到的名称和单价。 */
export function toOrderView(row: OrderWithItems): Order {
  return {
    id: row.id,
    status: row.status,
    totalCents: row.totalCents,
    recipient: row.recipient,
    phone: row.phone,
    address: row.address,
    createdAt: row.createdAt.toISOString(),
    paidAt: row.paidAt?.toISOString() ?? null,
    items: row.items.map(({ productId, productName, priceCents, quantity }) => ({
      productId, productName, priceCents, quantity,
    })),
  };
}
