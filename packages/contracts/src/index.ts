/** 定义 HTTP 可公开的数据形状，供浏览器和服务端用 import type 共享。 */

/** 成功响应保留真实 HTTP 状态码，并通过 data 携带业务结果。 */
export interface ApiSuccess<T> {
  /** 固定字面量 true，让 TypeScript 在判断 success 后缩小到成功响应类型。 */
  success: true;
  /** 与真实 HTTP 状态码一致，创建资源为 201，普通查询/登录通常为 200。 */
  statusCode: number;
  /** 面向用户的通用成功说明，业务对象放在 data 中。 */
  message: string;
  /** T 由调用接口的页面指定，例如 PublicUser 或 Product[]。 */
  data: T;
}

/** 错误响应提供面向用户的摘要，参数校验明细统一放入 errors。 */
export interface ApiFailure {
  /** 固定 false，客户端据此读取 message/errors，而不是尝试读取 data。 */
  success: false;
  /** 客户端据此区分 401 未认证、403 无权限和服务器错误等情况。 */
  statusCode: number;
  /** 单条业务异常说明，或“请求参数校验失败”等摘要。 */
  message: string;
  /** DTO 校验的逐条错误；普通业务异常没有明细时为空数组。 */
  errors: string[];
}

/** 用 success 区分成功与失败，客户端可据此读取各自的字段。 */
export type ApiResponse<T> = ApiSuccess<T> | ApiFailure;

/** 健康接口的公开结果，用于确认 API 进程可响应请求。 */
export interface Health {
  /** 当前健康状态，类型限制为固定值。 */
  status: 'ok';
  /** 服务名称，便于识别请求实际到达了哪个应用。 */
  service: 'nest-shopping-api';
}

/** 商店只公开商品购买相关字段。金额以人民币分传输。 */
export interface Product {
  /** 数据库商品 ID，购物车和订单使用它关联商品。 */
  id: string;
  /** 可读且唯一的商品标识，适合示例数据或展示链接。 */
  slug: string;
  /** 商品展示名称。 */
  name: string;
  /** 商品介绍文字。 */
  description: string;
  /** 商品分类，本项目用字符串表示以简化教学模型。 */
  category: string;
  /** 价格单位为分，使用整数避免用浮点数计算金额。 */
  priceCents: number;
  /** 查询当时的可售库存；真正下单仍由后端事务检查和扣减。 */
  stock: number;
}

/** 顾客由注册创建，管理角色由部署者授予。 */
export type UserRole = 'CUSTOMER' | 'ADMIN';

/** 公开账户字段。角色用于导航，授权由 API 查询数据库。 */
export interface PublicUser {
  /** 公开账号 ID，前端可用作账号切换检查，但不能用它代替认证凭证。 */
  id: string;
  /** 已规范化的邮箱，用于页面展示当前账号。 */
  email: string;
  /** 控制导航入口显示；管理员操作仍由后端 AdminGuard 查询实际角色并授权。 */
  role: UserRole;
}

/** 管理员需要额外看到上下架状态。 */
export interface AdminProduct extends Product {
  /** 是否上架；下架商品仍保留历史订单中的成交信息。 */
  active: boolean;
}

/**
 * 认证服务内部结果，也是终端模式注册/登录/刷新的 data 结构。
 * 网页模式不返回此对象：Controller 把令牌写入 HttpOnly Cookie，JSON 只返回 PublicUser。
 */
export interface AuthSession {
  /** 调用业务接口的短期 JWT，终端放在 Authorization: Bearer <token> 中。 */
  accessToken: string;
  /** 只用来刷新会话的 JWT，每次刷新后都必须改用返回的新值。 */
  refreshToken: string;
  /** 本轮 Access Token 的有效秒数，通常为 900，接近会话截止时会缩短。 */
  expiresIn: number;
  /** 到初次登录七天截止点的剩余秒数，刷新不会把总期限向后推。 */
  refreshExpiresIn: number;
  /** 已过滤密码摘要的用户资料，供页面显示账号和角色。 */
  user: PublicUser;
}

/** 当前商品的购买信息和已选数量。 */
export interface CartLine {
  /** 指向当前商品，用于调整或删除购物车项。 */
  productId: string;
  /** 本次查询时的商品名称。 */
  name: string;
  /** 本次查询时的单价，单位为分。 */
  priceCents: number;
  /** 下架后购物车仍可展示该项，但不能以此直接成交。 */
  active: boolean;
  /** 当前可售库存，供页面展示数量限制。 */
  stock: number;
  /** 用户选择的件数，是否能购买仍由结账事务最终检查。 */
  quantity: number;
}

/** 小计是预估值，取决于获取购物车时的商品价格。 */
export interface Cart {
  /** 购物车中各商品的当前信息和选购数量。 */
  items: CartLine[];
  /** 当前估算总价，单位为分，正式成交价格以创建订单的结果为准。 */
  totalCents: number;
}

/** 订单明细保留成交时的名称与价格。 */
export interface OrderLine {
  /** 关联的原商品 ID，方便追踪商品来源。 */
  productId: string;
  /** 下单时保存的商品名称快照，不随商品之后改名而变化。 */
  productName: string;
  /** 下单时的单价快照，单位为分。 */
  priceCents: number;
  /** 本条订单明细的成交件数。 */
  quantity: number;
}

/** 待支付是初始状态。支付和取消分别进入自己的终态。 */
export type OrderStatus = 'PENDING_PAYMENT' | 'PAID' | 'CANCELLED';

/** 列表摘要不含配送资料和订单行。 */
export interface OrderSummary {
  /** 订单 ID，查看详情、支付和取消时使用。 */
  id: string;
  /** 当前生命周期状态，由后端控制合法的状态转换。 */
  status: OrderStatus;
  /** 下单时确定的订单总额，单位为分。 */
  totalCents: number;
  /** 创建时间的 ISO 字符串，避免在 JSON 中假装传输了 Date 实例。 */
  createdAt: string;
}

/** 订单日期使用 ISO 字符串，浏览器可按本地时区显示。 */
export interface Order extends OrderSummary {
  /** 收件人姓名，属于订单配送资料。 */
  recipient: string;
  /** 收件联系电话。 */
  phone: string;
  /** 下单时保存的收货地址，不随用户之后填写的地址变化。 */
  address: string;
  /** 支付成功时间的 ISO 字符串，未支付时为 null。 */
  paidAt: string | null;
  /** 成交明细快照，与购物车中的实时商品信息含义不同。 */
  items: OrderLine[];
}
