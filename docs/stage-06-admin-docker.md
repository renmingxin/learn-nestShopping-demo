# 阶段 6 · 商品管理与 Docker 交付

对应快照为 `git switch --detach stage-6`。上一阶段为 `stage-5`。

## 一、本阶段目标

以管理员身份新增、编辑、上下架商品并调整库存。在干净的 PostgreSQL 卷上用同一条 Compose 命令构建和启动全栈。

## 二、新引入的概念

### 认证与授权

认证决定「你是谁」，授权决定「你可以执行什么操作」。管理路由先执行 `AuthGuard`，再执行 `AdminGuard` 查询数据库。账号资料的角色只用于渲染菜单，所有管理请求仍要经过两个 Guard。

增减库存的表单提交旧库存与增量。SQL 在同一条更新语句比较旧值并调整数量。顾客在管理员打开页面后下单时，旧值判断可发现冲突。商品资料编辑独立于库存操作，历史订单读取已经保存的明细。

### 容器、启动顺序与反向代理

Dockerfile 的依赖层依据锁文件安装。API 镜像携带迁移工具。Web 构建阶段由 Vite 生成静态产物，运行时由 Caddy 提供页面和 `/api` 代理。Compose 使用服务名建立内部网络，并通过健康检查协调启动。

```text
PostgreSQL 健康 → NestJS 应用迁移和种子数据 → API 健康 → Caddy 对外服务
```

## 三、关键文件讲解

- `auth/admin.guard.ts` 查询当前角色。把权限留在数据库，调用方无法通过改浏览器状态取得管理能力。
- `products/admin-products.service.ts` 使用带旧库存条件的增量更新。读取到过时数据时返回 409，重新打开商品列表可确认变化。
- `db/seed.ts` 重复执行可以初始填充商品和管理员，保留管理员密码和已经修改过的商品。
- `Dockerfile`、`compose.yaml`、`docker/Caddyfile` 分别处理镜像构建、进程编排与同源 HTTP。开发期 Vite 也使用同一相对路径。
- `apps/web/src/AdminDrawer.tsx` 用独立表单区分库存调整和商品资料。表格保留列标题和行标题，窄容器可滚动。

## 四、如何验证

```powershell
Copy-Item .env.example .env
docker compose up -d --build --wait
docker compose ps
Invoke-RestMethod http://127.0.0.1:8080/api/health
```

全新数据库依次执行六个迁移，页面应有六件示例商品。用配置文件的管理员登录，新增商品、改售价和库存，再下架。切换普通账号，确认目录可见性与权限。对既有订单确认明细金额没有变化。

在一个独立教学实例启动后可执行 `pnpm smoke`。脚本创建验收用户、商品和订单，默认访问 8080，也可通过 `SHOP_API_URL` 指定验证实例的 `/api` 地址。

## 五、常见问题

**API 日志显示没有 `JWT_SECRET`。** 容器从根目录的 `.env` 接收配置，`apps/api/.env` 给本机进程使用。先核对自己正在运行哪种环境。

**为什么看到了页面，首次构建却等了很久？** 镜像首次需要拉取 Node、PostgreSQL、Caddy 以及 Linux 依赖。依赖层只复制清单与锁文件，后续仅改业务代码时可以复用。

**构建成功后页面为什么还要用浏览器验收？** 依赖被拆分后，浏览器才会实际执行初始化顺序。本阶段在实际运行中发现一次手动分块的初始化错误，最终将账号、订单和管理面板各自按需加载，并重新验证完整操作。

**启动后管理员密码没随配置变化。** 种子脚本只在账号尚未创建时用该密码。重复启动沿用这个数据库里的已注册账号和摘要。

## 六、本阶段文件变更清单

### 新增

| 文件 | 改动 |
| --- | --- |
| `.dockerignore` | 避免把本机依赖、凭证和生成物传到 Linux 构建上下文。 |
| `.env.example` | 配置容器访问端口、签名和管理员初始化。 |
| `Dockerfile` | 分离依赖、Nest API 镜像和 Caddy 前端产物。 |
| `docker/Caddyfile` | 对外提供静态页面并同源代理 /api 请求。 |
| `apps/api/prisma/migrations/0006_admin_role/migration.sql` | 为新旧账户补充默认 CUSTOMER 角色。 |
| `apps/api/src/auth/admin.guard.ts` | 在认证之后校验数据库中的管理权限。 |
| `apps/api/src/common/trim-text.ts` | 为多个 DTO 复用安全的空白清理。 |
| `apps/api/src/products/product-view.ts` | 统一公开和管理端的商品投影。 |
| `apps/api/src/products/admin-product.dto.ts` | 区分商品新增、资料更新和按旧值调整库存的请求。 |
| `apps/api/src/products/admin-products.controller.ts` | 提供受角色保护的商品管理接口。 |
| `apps/api/src/products/admin-products.service.ts` | 写入商品资料、上下架以及并发安全的库存增减。 |
| `apps/web/src/AdminDrawer.tsx` | 增加商品表格、建品、编辑、上下架和库存表单。 |
| `scripts/verify-store.mjs` | 覆盖身份、并发结账、取消、支付、库存与管理权限。 |
| `docs/01-PRD.md` | 记录人员角色、操作路径、状态规则和逐条验收条件。 |
| `docs/02-architecture.md` | 汇总请求链、数据模型、接口和订单断点路径。 |
| `overview.md` | 汇总选版、功能和实际验证。 |
| `docs/stage-06-admin-docker.md` | 记录本阶段的目标、原理、运行步骤与文件变更。 |

### 修改

| 文件 | 改动 |
| --- | --- |
| `compose.yaml` | 增加 API 和 Web 服务与健康检查启动顺序。 |
| `apps/api/prisma/schema.prisma` | 声明角色及账户默认值。 |
| `apps/api/.env.example` | 增加源码调试时的管理员初始化配置。 |
| `apps/api/src/db/seed.ts` | 按环境变量创建管理员，保留已有账号及商品。 |
| `apps/api/src/auth/auth.service.ts` | 在公开会话字段中附带角色，缩小登录读取字段。 |
| `apps/api/src/orders/checkout.dto.ts` | 复用共享的文本规范化函数。 |
| `apps/api/src/products/products.service.ts` | 沿用公开字段投影查询目录。 |
| `apps/api/src/products/products.module.ts` | 登记管理员 Guard、管理控制器与服务。 |
| `packages/contracts/src/index.ts` | 声明角色和管理端产品视图。 |
| `apps/web/src/App.tsx` | 加入商品管理入口，按需加载账号、订单和管理面板；更新商品后刷新目录。 |
| `apps/web/src/styles.css` | 提供管理表格容器与操作区间距。 |
| `apps/web/src/AuthDialog.tsx` | 改为默认导出，供应用壳按需加载。 |
| `apps/web/src/OrdersDrawer.tsx` | 改为默认导出，打开订单时再加载。 |
| `package.json` | 暴露完整商城的冒烟验证命令。 |
| `docs/03-startup-guide.md` | 补充全容器与源码两种启动顺序、端口、调试和排错。 |
| `README.md` | 提供最终启动命令、7 阶段索引、产品和架构入口。 |
| `pnpm-workspace.yaml` | 对 Prisma CLI 的间接 Effect 依赖做范围明确的安全更新。 |
| `pnpm-lock.yaml` | 记录修正后的依赖图和完整性校验。 |
