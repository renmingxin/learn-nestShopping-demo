/** 把 Prisma Client 接入 Nest 生命周期，一个 API 进程共享一组数据库连接。 */
import { Injectable, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import { PrismaClient } from '../generated/prisma/client.js';
import { createPostgresAdapter } from './prisma-client.js';

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  /** Nest 创建单例时才读环境变量，以便测试和容器覆盖本地设置。 */
  constructor() {
    super({ adapter: createPostgresAdapter() });
  }

  /** 尝试连接后再开始监听，使错误在启动日志中显现。 */
  async onModuleInit() {
    await this.$connect();
  }

  /** 给连接池关闭的机会，便于本地热重启。 */
  async onModuleDestroy() {
    await this.$disconnect();
  }
}
