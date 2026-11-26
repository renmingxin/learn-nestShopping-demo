/** 将商品查询规则与 HTTP 参数解耦，集中约束访客能看到的数据。 */
import { Injectable, NotFoundException } from '@nestjs/common';
import type { Product } from '@shop/contracts';
import { PrismaService } from '../db/prisma.service.js';

const productView = {
  id: true,
  slug: true,
  name: true,
  description: true,
  category: true,
  priceCents: true,
  stock: true,
} as const;

@Injectable()
export class ProductsService {
  /** 复用模块导出的数据库单例，避免每次请求都建连接池。 */
  constructor(private readonly db: PrismaService) {}

  /** 显式投影公开字段，只返回已上架的商品。 */
  list(): Promise<Product[]> {
    return this.db.product.findMany({ where: { active: true }, select: productView, orderBy: { slug: 'asc' } });
  }

  /** 直接在查询中附带上架条件，使详情与列表使用同一条可见性规则。 */
  async detail(slug: string): Promise<Product> {
    const product = await this.db.product.findUnique({ where: { slug, active: true }, select: productView });
    if (!product) throw new NotFoundException('商品不存在或已下架。');
    return product;
  }
}
