/** PostgreSQL 可串行化事务冲突时从头重试，避免继续使用已回滚的快照。 */
import { ConflictException } from '@nestjs/common';
import { setTimeout as delay } from 'node:timers/promises';
import { Prisma } from '../generated/prisma/client.js';
import type { PrismaService } from './prisma.service.js';

const maxAttempts = 3;

/** 整个回调可被重跑，回调内只做数据库操作；发送消息等副作用应在提交后处理。 */
export async function runSerializableTransaction<T>(
  db: PrismaService,
  work: (tx: Prisma.TransactionClient) => Promise<T>,
): Promise<T> {
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await db.$transaction(work, {
        isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
      });
    } catch (error) {
      if (
        !(error instanceof Prisma.PrismaClientKnownRequestError) ||
        error.code !== 'P2034'
      )
        throw error;
      // 稍微错开两次事务，减少再次竞争同一行的概率。
      if (attempt < maxAttempts) await delay(15 * attempt);
    }
  }
  throw new ConflictException('数据刚刚发生变更，请重试。');
}
