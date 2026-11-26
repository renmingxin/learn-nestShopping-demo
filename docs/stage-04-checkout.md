# 阶段 4 · 结账与数据库事务

对应快照为 `git switch --detach stage-4`。上一阶段为 `stage-3`。

## 一、本阶段目标

从购物车提交收件信息，看到待支付订单。用并发请求观察订单、库存和购物车怎样一起变化。

## 二、新引入的概念

### 从购物车结算到订单快照

浏览商品和购物车时看到的是实时价格。下单时服务端在事务中读取库存和售价，计算应付总额，并把商品名、单价和数量写进订单明细。历史金额能够从快照重算。

### 原子性与并发

先查库存再单独扣库存会给两个并发买家相同的库存答复。事务中的 `UPDATE ... WHERE stock >= quantity` 把条件和扣减放在一条原子语句里。若某件商品不够，抛出 409，前面已扣的库存随事务回滚。

写购物车和结账用相同的可串行化隔离级别。PostgreSQL 发现并发读写无法等价为某种串行顺序时会拒绝一个事务。应用用新快照重试整个事务，并设置重试上限。

### 幂等键

浏览器发出请求后可能丢失响应。`(userId, requestId)` 的唯一约束让同一表单的重试关联原来的订单。相同的键与收货信息复用订单；收货信息不同返回 409。

## 三、关键文件讲解

- `orders/checkout.dto.ts` 确定请求只收配送信息和重试键。多传价格、订单状态或用户 ID 会被白名单拦截。
- `orders/orders.service.ts` 把扣库存、订单明细与清购物车放进同一个事务。按商品 ID 排序后锁定，减少多个订单争抢同一组商品时的锁顺序冲突。
- `db/transaction.ts` 只针对 Prisma 的事务冲突重试。业务 409 原样返回，让调用方能区分需改数量的场景。
- `apps/web/src/CheckoutForm.tsx` 让同一表单重试复用请求键。地址字段标出自动填充的配送用途。

## 四、如何验证

按启动指南应用迁移 `0004_orders`。先按[阶段 3](stage-03-cart.md) 注册并向购物车设置商品数量。保留该终端的 `$headers` 和 `$base`，再运行下面的命令。

```powershell
$orderInput = @{
  requestId = [guid]::NewGuid().ToString()
  recipient = '学习用户'
  phone = '13800138000'
  address = '北京市学习路 1 号'
} | ConvertTo-Json
$first = Invoke-RestMethod "$base/orders" -Method Post -ContentType 'application/json; charset=utf-8' -Headers $headers -Body $orderInput
$retry = Invoke-RestMethod "$base/orders" -Method Post -ContentType 'application/json; charset=utf-8' -Headers $headers -Body $orderInput
$first.id -eq $retry.id
Invoke-RestMethod "$base/cart" -Headers $headers
```

ID 比较为 `True`，购物车为空，订单为 `PENDING_PAYMENT`。网页流程是查看详情、加入购物车、去结账、填写收货资料。用两个账号分别加入最后可售的数量再同时下单，一次 201、一次 409；失败方购物车仍有原条目，库存保持非负。

## 五、常见问题

**购物车里显示可买，提交却出现 409。** 从加入购物车到结账之间，其他买家可能已下单。库存读取用于展示，事务中的条件扣减决定是否可以创建订单。

**重复提交为何有时是 409？** 重复键对应同一次表单。用同样的配送资料重试会复用订单；换了收件资料要开启新的结账。

## 六、本阶段文件变更清单

### 新增

| 文件 | 改动 |
| --- | --- |
| `apps/api/prisma/migrations/0004_orders/migration.sql` | 创建订单表、明细、初始状态和用户范围内的请求键唯一索引。 |
| `apps/api/src/db/transaction.ts` | 用带上限的重试处理 PostgreSQL 序列化冲突。 |
| `apps/api/src/orders/checkout.dto.ts` | 仅接收收货资料和幂等请求键。 |
| `apps/api/src/orders/order-view.ts` | 把数据库订单映射为公开快照。 |
| `apps/api/src/orders/orders.service.ts` | 查购物车、重新定价、扣库、存订单并清空购物车。 |
| `apps/api/src/orders/orders.controller.ts` | 注册认证后的结账 POST。 |
| `apps/api/src/orders/orders.module.ts` | 组织订单业务边界。 |
| `apps/web/src/CheckoutForm.tsx` | 添加收货字段、提交状态和幂等键。 |
| `docs/stage-04-checkout.md` | 记录本阶段的目标、原理、运行步骤与文件变更。 |

### 修改

| 文件 | 改动 |
| --- | --- |
| `apps/api/prisma/schema.prisma` | 记录订单、快照明细及其与用户和商品的关系。 |
| `apps/api/src/app.module.ts` | 导入订单模块。 |
| `apps/api/src/cart/cart.service.ts` | 让购物车的写入与结账参与同一可串行化隔离策略。 |
| `packages/contracts/src/index.ts` | 补充订单与明细输出类型。 |
| `apps/web/src/useCart.ts` | 提供结账成功后刷新小计和条目的入口。 |
| `apps/web/src/ShoppingCart.tsx` | 串联购物车、填写地址和下单结果。 |
| `apps/web/src/styles.css` | 补充操作区、结账表单和加入按钮的布局。 |
| `README.md` | 加入结账与事务章节。 |
