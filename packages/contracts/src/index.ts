/** 定义 HTTP 可公开的数据形状，供浏览器和服务端用 import type 共享。 */
export interface Health {
  status: 'ok';
  service: 'nest-shopping-api';
}

/** 商店只公开商品购买相关字段。金额以人民币分传输。 */
export interface Product {
  id: string;
  slug: string;
  name: string;
  description: string;
  category: string;
  priceCents: number;
  stock: number;
}

/** 公开账户字段。密码摘要只用于服务端认证。 */
export interface PublicUser {
  id: string;
  email: string;
}

/** 注册和登录返回相同形状，前端只需维护一种会话状态。 */
export interface AuthSession {
  accessToken: string;
  user: PublicUser;
}
