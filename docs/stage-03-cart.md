# 阶段 3 · 购物车

对应快照为 `git switch --detach stage-3`。上一阶段为 `stage-2`。

## 一、本阶段目标

登录后添加商品、改数量、移除商品，并用两个账号观察数据如何隔离。

## 二、新引入的概念

### 关系与联合主键

购物车是用户与商品的多对多关系，中间表还要存数量。联合主键 `(userId, productId)` 表达「同一用户的一件商品只有一条记录」。Prisma 的关系加载拿到当前商品信息，计算临时小计并交给前端。

### 资源设计与用户隔离

`PUT /cart/items/:productId` 把数量设成调用方提交的绝对值，重试同一请求仍保持这个值。`DELETE` 负责移除，条目为空也可成功。所有写操作的数据库条件都包含 JWT 提取的用户 ID。

## 三、关键文件讲解

- `prisma/schema.prisma` 中的 `CartItem` 同时关联 User 和 Product。外键保护关系完整性，联合主键支撑一次 upsert。
- `cart/cart.controller.ts` 用类级 Guard 覆盖三个入口。Controller 显式把用户 ID 传给 Service。
- `cart/cart.service.ts` 返回实时价格与库存。加购时只检查当前库存，购物车条目可以等待客户继续选择。
- `apps/web/src/useCart.ts` 把成功后的服务端返回值作为页面数据源。错误提示保留在购物车里，原数量可对照。

## 四、如何验证

按启动指南应用 `0003_cart` 并启动。依赖版本沿用阶段 2，切换标签后仍要生成对应的 Prisma Client。

```powershell
$base = 'http://127.0.0.1:3000/api'
$account = @{ email = "cart-$([guid]::NewGuid())@shop.test"; password = 'Study-shop-2026!' } | ConvertTo-Json
$session = Invoke-RestMethod "$base/auth/register" -Method Post -ContentType 'application/json' -Body $account
$headers = @{ Authorization = "Bearer $($session.accessToken)" }
$product = Invoke-RestMethod "$base/products/ceramic-mug"
$line = "$base/cart/items/$($product.id)"
Invoke-RestMethod $line -Method Put -ContentType 'application/json' -Headers $headers -Body '{"quantity":2}'
Invoke-RestMethod "$base/cart" -Headers $headers
Invoke-RestMethod $line -Method Delete -Headers $headers
```

全新的练习库里，商品价格 5900 分，设置两件后 `totalCents` 是 11800，删除后为 0。用另一个新账号查询购物车，应返回空数组。网页上执行同样的添加、加减和移除，并打开开发者工具对照 PUT 和 DELETE。

## 五、常见问题

**切换标签后 Client 里没有 cartItem。** 当前 Client 仍来自旧 Schema。重新执行 `pnpm db:generate` 并应用迁移。

**提交 `"2"` 为何返回 400？** JSON 中带引号的值是字符串，DTO 要求数字整数。网页的数量按钮直接产生数字。

## 六、本阶段文件变更清单

### 新增

| 文件 | 改动 |
| --- | --- |
| `apps/api/prisma/migrations/0003_cart/migration.sql` | 创建购物车条目、联合主键和两个外键。 |
| `apps/api/src/cart/cart.dto.ts` | 约束可提交的绝对数量为 1–99。 |
| `apps/api/src/cart/cart.service.ts` | 按当前用户读、写、删除条目，计算小计。 |
| `apps/api/src/cart/cart.controller.ts` | 声明受保护的购物车读、更新和删除路由。 |
| `apps/api/src/cart/cart.module.ts` | 组合购物车、数据库和认证模块。 |
| `apps/web/src/useCart.ts` | 封装服务端购物车读取与写后更新。 |
| `apps/web/src/ShoppingCart.tsx` | 显示抽屉、数量按钮、移除和小计。 |
| `docs/stage-03-cart.md` | 记录本阶段的目标、原理、运行步骤与文件变更。 |

### 修改

| 文件 | 改动 |
| --- | --- |
| `apps/api/prisma/schema.prisma` | 将购物车连接到 User 与 Product。 |
| `apps/api/src/app.module.ts` | 加入购物车模块。 |
| `packages/contracts/src/index.ts` | 声明可返回的购物车及条目字段。 |
| `apps/web/src/Catalog.tsx` | 在详情面板提供加入购物车入口。 |
| `apps/web/src/App.tsx` | 为已登录用户挂载购物车，访客加入时弹出登录。 |
| `apps/web/src/styles.css` | 增加购物车列表和数量控件布局。 |
| `README.md` | 登记本阶段的练习入口。 |
