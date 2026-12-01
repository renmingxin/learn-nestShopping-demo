/** 管理端写入影响未来购买，订单快照继续使用当时保存的商品名与单价。 */
import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { AdminProduct } from '@shop/contracts';
import { PrismaService } from '../../database/prisma.service.js';
import { Prisma } from '../../generated/prisma/client.js';
import type {
  CreateProductDto,
  ProductFieldsDto,
} from './dto/admin-product.dto.js';
import { adminProductView } from './product-view.js';

// 库存字段使用 PostgreSQL 的 32 位整数。
const maxStock = 2_147_483_647;

@Injectable()
export class AdminProductsService {
  /** 与顾客目录共享数据库，但使用独立的可写服务。 */
  constructor(private readonly db: PrismaService) {}

  /** 管理界面同时需要已上架和下架条目。 */
  list(): Promise<AdminProduct[]> {
    return this.db.product.findMany({
      select: adminProductView,
      orderBy: { slug: 'asc' },
    });
  }

  /** 唯一索引保证同一个商品标识只对应一条记录。 */
  async create(input: CreateProductDto): Promise<AdminProduct> {
    try {
      return await this.db.product.create({
        data: input,
        select: adminProductView,
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new ConflictException('该商品标识已存在。');
      }
      throw error;
    }
  }

  /** 商品资料更新与库存分开，避免保存旧表单时覆盖正在发生的扣库。 */
  async update(id: string, input: ProductFieldsDto): Promise<AdminProduct> {
    try {
      return await this.db.product.update({
        where: { id },
        data: input,
        select: adminProductView,
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2025'
      ) {
        throw new NotFoundException('商品不存在。');
      }
      throw error;
    }
  }

  /** 在同一条写语句比较旧库存并加上增量。遇到并发下单时要求管理员重新读取。 */
  async adjustStock(
    id: string,
    expectedStock: number,
    delta: number,
  ): Promise<AdminProduct> {
    const nextStock = expectedStock + delta;
    if (nextStock < 0 || nextStock > maxStock) {
      throw new ConflictException('调整后的库存会超出范围。');
    }

    try {
      return await this.db.product.update({
        where: { id, stock: expectedStock },
        data: { stock: { increment: delta } },
        select: adminProductView,
      });
    } catch (error) {
      if (
        !(error instanceof Prisma.PrismaClientKnownRequestError) ||
        error.code !== 'P2025'
      ) {
        throw error;
      }

      // 条件更新落空时，区分商品消失与库存已经被其他请求改动。
      const product = await this.db.product.findUnique({
        where: { id },
        select: { id: true },
      });
      if (!product) throw new NotFoundException('商品不存在。');
      throw new ConflictException('库存已变化，请返回商品列表查看最新数量。');
    }
  }
}
