/** 两套视图复用商品基本字段，只有管理端可看到下架标识。 */
export const productView = {
  id: true,
  slug: true,
  name: true,
  description: true,
  category: true,
  priceCents: true,
  stock: true,
} as const;

export const adminProductView = { ...productView, active: true } as const;
