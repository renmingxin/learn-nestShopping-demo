# 请求与数据设计

## 请求如何经过系统

```mermaid
flowchart LR
  Browser["React 页面"] --> Proxy["Vite 开发代理 / Caddy"]
  Proxy --> Nest["NestJS 路由"]
  Nest --> Guard["受保护接口的 Guard"]
  Guard --> Pipe["DTO ValidationPipe"]
  Pipe --> Controller["Controller"]
  Controller --> Service["Service"]
  Service --> Prisma["PrismaService / PostgreSQL 适配器"]
  Prisma --> Database[("PostgreSQL")]
```

公开路由直接经过全局管道和控制器。受保护路由首先验证 JWT，管理员路由随后查询角色。Controller 负责取参数和身份，Service 负责状态、金额、库存与事务。工作区契约描述公开 JSON，数据库生成类型只在后端使用。

## 统一 HTTP 响应

启动入口 `main.ts` 用 `useGlobalInterceptors` 注册 `ApiResponseInterceptor`。控制器继续返回业务对象或数组，拦截器在响应发出前把它放入 `data`。下面是 `GET /api/health` 的 HTTP 200 响应，创建资源时仍使用 HTTP 201。

```json
{
  "success": true,
  "statusCode": 200,
  "message": "请求成功。",
  "data": { "status": "ok", "service": "nest-shopping-api" }
}
```

启动入口用 `useGlobalFilters` 注册 `HttpExceptionFilter`，并传入当前应用的 HTTP 适配器。Guard、ValidationPipe 和业务代码抛出的异常统一走过滤器。下面是注册时密码长度无效的 HTTP 400 响应。

```json
{
  "success": false,
  "statusCode": 400,
  "message": "请求参数校验失败。",
  "errors": ["注册密码必须恰好是 6 个字符。"]
}
```

业务异常的说明放在 `message`，这时 `errors` 是空数组。未知异常使用 HTTP 500，客户端收到通用消息，服务端保留堆栈。响应体的 `statusCode` 与实际 HTTP 状态码一致。前后端共享 `ApiSuccess<T>` 和 `ApiFailure` 类型，前端 `apiRequest` 统一取出 `data` 或把错误说明交给页面。

## 数据关系

| 模型 | 关键字段与索引 | 用途 |
| --- | --- | --- |
| User | 唯一 `email`、`role` | 账户、认证与授权 |
| Product | 唯一 `slug`、`priceCents`、`stock`、`active` | 公开目录和后台库存 |
| CartItem | 联合主键 `(userId, productId)` | 个人选购数量 |
| Order | 唯一 `(userId, requestId)`，索引 `(userId, createdAt)` | 订单头、状态、配送信息、幂等 |
| OrderItem | 联合主键 `(orderId, productId)` | 成交时商品名、售价与数量 |

## 接口索引

路径以 `/api` 开头。网页请求带 `X-Shop-Session: cookie`。注册或登录时，Controller 把 JWT 写入一小时的 `HttpOnly` Cookie，响应数据是公开用户资料。刷新时浏览器把 Cookie 发给 `/auth/me`，由 Guard 验证签名及有效期。退出时服务端发送同名的过期 Cookie。

终端练习可以在注册或登录响应的 `data.accessToken` 中取令牌，再为私有路由添加 `Authorization: Bearer <accessToken>`。

| 方法 | 路径 | 权限 | 含义 |
| --- | --- | --- | --- |
| GET | `/health` | 公开 | 检查 HTTP 服务 |
| GET | `/products`、`/products/:slug` | 公开 | 上架目录和详情 |
| POST | `/auth/register`、`/auth/login` | 公开 | 用邮箱、密码取得会话 |
| GET | `/auth/me` | 已登录 | 公开账号资料 |
| POST | `/auth/logout` | 同源网页 | 清除浏览器会话 |
| GET | `/cart` | 已登录 | 当前购物车 |
| PUT / DELETE | `/cart/items/:productId` | 已登录 | 设置绝对数量或移除 |
| POST | `/orders` | 已登录 | 按购物车创建订单 |
| GET | `/orders`、`/orders/:id` | 已登录 | 当前用户的摘要或完整订单 |
| POST | `/orders/:id/pay`、`/orders/:id/cancel` | 订单所属用户 | 模拟支付或取消 |
| GET / POST | `/admin/products` | 管理员 | 全部商品或新增商品 |
| PUT | `/admin/products/:id` | 管理员 | 更新名称、描述、分类、售价和上架状态 |
| PATCH | `/admin/products/:id/stock` | 管理员 | 用 `expectedStock` 和 `delta` 调整库存 |

各接口的请求字段与校验写在 `apps/api/src` 的业务 DTO，响应类型在 `packages/contracts/src/index.ts`。常见的响应码含义为 400 参数不合法、401 未认证、403 角色不足、404 资源不存在或不可见、409 与现有状态发生冲突。

## 追踪一笔订单

1. 在 `OrdersController.checkout` 看请求如何提取用户 ID 和结账 DTO。
2. 进入 `OrdersService.checkout`，跟踪本用户的重试键、购物车、订单明细和条件扣库。
3. 在 `db/transaction.ts` 看 PostgreSQL 返回事务冲突时，为什么应用要用新快照重跑整个回调。
4. 在 `OrdersService.transition` 对比取消待支付订单与重复取消的路径。
5. 下单后从数据库查看 `Order` 和 `OrderItem`，修改商品售价后重新获取订单，核对保存的快照。

课程按这个调用顺序拆解后端。初次学习先启动项目和运行阶段命令，再回看这份全局设计。
