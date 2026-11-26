/** Prisma CLI 在 Nest 应用之外运行，所以单独声明迁移目录和连接来源。 */
import 'dotenv/config';
import { defineConfig } from 'prisma/config';

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: { path: 'prisma/migrations' },
  // generate 只需要 schema。migrate 在执行时才要求连接串。
  datasource: { url: process.env.DATABASE_URL },
});
