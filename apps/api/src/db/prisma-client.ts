/** 运行时与种子脚本共享 PostgreSQL 适配器和连接参数的创建逻辑。 */
import { PrismaPg } from '@prisma/adapter-pg';

/** 在进程启动阶段暴露缺少连接串的问题，让错误直接指向配置。 */
export function createPostgresAdapter() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error('请在 apps/api/.env 中配置 DATABASE_URL。');

  return new PrismaPg({ connectionString, connectionTimeoutMillis: 5000 });
}
