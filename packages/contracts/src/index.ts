/** 定义 HTTP 可公开的数据形状，供浏览器和服务端用 import type 共享。 */

/** 成功响应保留真实 HTTP 状态码，并通过 data 携带业务结果。 */
export interface ApiSuccess<T> {
  success: true;
  statusCode: number;
  message: string;
  data: T;
}

/** 错误响应提供面向用户的摘要，参数校验明细统一放入 errors。 */
export interface ApiFailure {
  success: false;
  statusCode: number;
  message: string;
  errors: string[];
}

/** 用 success 区分成功与失败，客户端可据此读取各自的字段。 */
export type ApiResponse<T> = ApiSuccess<T> | ApiFailure;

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

/** 顾客由注册创建，管理角色由部署者授予。 */
export type UserRole = 'CUSTOMER' | 'ADMIN';

/** 公开账户字段。角色用于导航，授权由 API 查询数据库。 */
export interface PublicUser {
  id: string;
  email: string;
  role: UserRole;
}

/** 管理员需要额外看到上下架状态。 */
export interface AdminProduct extends Product {
  active: boolean;
}

/** 终端的登录和刷新响应。网页通过 HttpOnly Cookie 接收两种令牌。 */
export interface AuthSession {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
  refreshExpiresIn: number;
  user: PublicUser;
}

/** 当前商品的购买信息和已选数量。 */
export interface CartLine {
  productId: string;
  name: string;
  priceCents: number;
  active: boolean;
  stock: number;
  quantity: number;
}

/** 小计是预估值，取决于获取购物车时的商品价格。 */
export interface Cart {
  items: CartLine[];
  totalCents: number;
}

/** 订单明细保留成交时的名称与价格。 */
export interface OrderLine {
  productId: string;
  productName: string;
  priceCents: number;
  quantity: number;
}

/** 待支付是初始状态。支付和取消分别进入自己的终态。 */
export type OrderStatus = 'PENDING_PAYMENT' | 'PAID' | 'CANCELLED';

/** 列表摘要不含配送资料和订单行。 */
export interface OrderSummary {
  id: string;
  status: OrderStatus;
  totalCents: number;
  createdAt: string;
}

/** 订单日期使用 ISO 字符串，浏览器可按本地时区显示。 */
export interface Order extends OrderSummary {
  recipient: string;
  phone: string;
  address: string;
  paidAt: string | null;
  items: OrderLine[];
}
