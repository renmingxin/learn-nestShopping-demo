# 阶段 5 · 模拟支付与订单状态

对应快照为 `git switch --detach stage-5`。上一阶段为 `stage-4`。

## 一、本阶段目标

查看自己的订单，模拟支付或取消待支付订单。通过状态和库存变化验证两个动作互斥。

## 二、新引入的概念

### 状态机

| 现有状态 | 事件 | 结果 |
| --- | --- | --- |
| 待支付 | 模拟支付 | 已支付，记录时间 |
| 待支付 | 取消 | 已取消，归还库存 |
| 已支付 | 再次模拟支付 | 返回已有支付结果 |
| 已取消 | 再次取消 | 返回已有取消结果 |
| 已支付/已取消 | 请求另一终态 | 返回 409 |

状态和库存同一事务提交。先用 `UPDATE` 的条件确保现有状态仍是待支付，再在取消事务里回补。连点按钮、重复请求或两个操作同时到达时，终态只能转换一次。

### 所有权与 404

列表、详情、支付和取消都以当前用户的 ID 过滤。请求其他人的订单和请求不存在的订单得到相同的 404。列表按时间返回最近 50 条摘要，收货详情需要单独读取。

## 三、关键文件讲解

- `orders/orders.service.ts` 把前面的事务重试用于状态竞争。Pay 和 Cancel 共用一个 `transition`，只有取消分支回补库存。已达目标状态时返回原结果。
- `orders/order-view.ts` 将内部时间映射成 ISO 字符串。在终端与浏览器比较时，可以区分服务端保存的时间和本地展示。
- `apps/web/src/OrdersDrawer.tsx` 根据服务端状态显示动作，取消前询问用户。后端仍会重新验证状态与所有权。

## 四、如何验证

应用 `0005_order_states` 后启动，按[阶段 4](stage-04-checkout.md) 创建订单，并保留其 `$first` 与 `$headers`。在网页「我的订单」也可完成同样操作。

```powershell
$orderUrl = "$base/orders/$($first.id)"
Invoke-RestMethod "$base/orders" -Headers $headers
Invoke-RestMethod "$orderUrl/cancel" -Method Post -Headers $headers
Invoke-RestMethod "$orderUrl/cancel" -Method Post -Headers $headers
Invoke-RestMethod "$orderUrl/pay" -Method Post -Headers $headers
```

两次取消都返回 `CANCELLED`，库存只回补一次；最后一次模拟支付返回 409。另建一单点击模拟支付，应为 `PAID` 并带 `paidAt`。用另一账号访问该订单 ID，预期 404。

## 五、常见问题

**为什么已支付订单不能取消？** 本课程的两个终态分别对应确认购买和释放库存。已支付订单的售后是独立业务流程。

**列表能看到订单，详情按钮却返回冲突。** 在多个窗口同时操作时，服务端可能已提交另一终态。重新打开该订单读取当前状态。

## 六、本阶段文件变更清单

### 新增

| 文件 | 改动 |
| --- | --- |
| `apps/api/prisma/migrations/0005_order_states/migration.sql` | 扩展订单状态、增加支付时间和用户时间索引。 |
| `apps/web/src/OrdersDrawer.tsx` | 展示列表、配送详情、模拟支付和取消确认。 |
| `docs/stage-05-order-lifecycle.md` | 记录本阶段的目标、原理、运行步骤与文件变更。 |

### 修改

| 文件 | 改动 |
| --- | --- |
| `apps/api/prisma/schema.prisma` | 声明新状态、支付时间和列表索引。 |
| `apps/api/src/orders/orders.controller.ts` | 增加我的订单列表、详情、支付与取消路由。 |
| `apps/api/src/orders/orders.service.ts` | 查询用户自己的订单，并用条件更新和事务实现状态转换。 |
| `apps/api/src/orders/order-view.ts` | 将可空支付时间映射成 ISO 字符串或 null。 |
| `packages/contracts/src/index.ts` | 展开状态集合，并抽出列表摘要类型。 |
| `apps/web/src/ShoppingCart.tsx` | 下单成功后提供进入订单列表的按钮。 |
| `apps/web/src/App.tsx` | 在登录后提供订单入口，并在退出时清理面板。 |
| `apps/web/src/styles.css` | 补充订单详情分区和长文本换行。 |
| `README.md` | 登记订单状态课程。 |
