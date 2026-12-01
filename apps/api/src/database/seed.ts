/** 提供可重复执行的演示数据。以 slug 定位已有商品，保留之后的库存和价格。 */
import 'dotenv/config';
import { PrismaClient } from '../generated/prisma/client.js';
import { createPostgresAdapter } from './prisma-client.js';
import { hashPassword, newPasswordPattern } from '../modules/auth/password.js';

const products = [
  { slug: 'ceramic-mug', name: '原釉陶瓷杯', description: '细颗粒釉面和圆润把手，适合每天的一杯咖啡。', category: '餐厨', priceCents: 5900, stock: 24 },
  { slug: 'canvas-tote', name: '本色帆布袋', description: '结实的棉帆布，放得下一本书和随身小物。', category: '出行', priceCents: 7900, stock: 18 },
  { slug: 'linen-notebook', name: '亚麻封面笔记本', description: '浅鼠尾草绿封面，平摊书写，内页为方格纸。', category: '书桌', priceCents: 4800, stock: 32 },
  { slug: 'dome-lamp', name: '圆顶阅读灯', description: '柔和的暖光照亮桌角，深绿色金属灯罩。', category: '书桌', priceCents: 23900, stock: 9 },
  { slug: 'stoneware-plate', name: '雾蓝浅盘', description: '略带手作纹理的釉面浅盘，盛放点心或简餐。', category: '餐厨', priceCents: 6900, stock: 16 },
  { slug: 'travel-bottle', name: '随行保温瓶', description: '拉丝不锈钢与轻巧瓶身，通勤时方便携带。', category: '出行', priceCents: 12900, stock: 12 },
];

const db = new PrismaClient({ adapter: createPostgresAdapter() });

try {
  for (const product of products) {
    await db.product.upsert({ where: { slug: product.slug }, create: product, update: {} });
  }
  await seedAdmin();
  console.log('示例商品已就绪。');
} finally {
  await db.$disconnect();
}

/** 管理员由部署者显式创建。已有顾客邮箱会冲突，重复播种保留管理员密码。 */
async function seedAdmin() {
  const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD;
  if (!email && !password) return;
  if (!email || !password) throw new Error('请同时配置管理员邮箱及密码。');
  const existing = await db.user.findUnique({ where: { email }, select: { role: true } });
  if (existing?.role === 'CUSTOMER') throw new Error('管理员邮箱已被顾客使用，请选择独立邮箱。');
  if (existing) return;
  // 创建账号时校验新规则，启动时继续保留已初始化的管理员凭证。
  if (!newPasswordPattern.test(password)) throw new Error('新建管理员的密码必须恰好是 6 个字符。');

  await db.user.create({ data: { email, passwordHash: await hashPassword(password), role: 'ADMIN' } });
  console.log('教学管理员已创建。');
}
