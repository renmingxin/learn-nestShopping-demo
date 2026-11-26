# 拾物商店

一个用真实购物流程学习 NestJS 的 TypeScript 全栈项目。打开阶段文档时，可以切换到对应的 Git 标签，运行该阶段的代码。

## 技术栈

| 层 | 技术 |
| --- | --- |
| 工作区 | pnpm Workspace，Node.js 24 LTS |
| 前端 | React、TypeScript、Vite、Ant Design |
| 后端 | NestJS、TypeScript、Express |
| 数据库 | PostgreSQL、Prisma、Docker Compose |
| 接口契约 | `@shop/contracts` 共享 TypeScript 类型 |

## 目录与端口

| 目录 | 职责 | 开发端口 |
| --- | --- | --- |
| `apps/web` | 页面、用户交互、请求 API | 5173 |
| `apps/api` | HTTP 路由、应用配置 | 3000 |
| `packages/contracts` | 对外响应的类型 | — |
| `apps/api/prisma` | 数据模型和迁移历史 | 54329（数据库的本机端口） |

## 分阶段学习路线

| 阶段 | 主题 | 新概念 | 可运行效果 | 标签 |
| --- | --- | --- | --- | --- |
| 0 | [工程与 HTTP](docs/stage-00-foundation.md) | Workspace、Nest 路由、Vite 代理 | 页面检查 API 连通性 | `stage-0` |
| 1 | [商品与数据库](docs/stage-01-catalog.md) | Schema、迁移、种子数据 | 从 PostgreSQL 浏览商品和详情 | `stage-1` |
| 2 | [注册与认证](docs/stage-02-auth.md) | ValidationPipe、scrypt、JWT、Guard | 注册登录和访问受保护接口 | `stage-2` |
| 3 | [购物车](docs/stage-03-cart.md) | 关系、联合主键、用户隔离 | 改变数量或移除个人购物车条目 | `stage-3` |
| 4 | [结账与数据库事务](docs/stage-04-checkout.md) | 整数金额、快照、可串行化事务、幂等键 | 下单扣库，重复提交复用订单 | `stage-4` |
| 5 | [模拟支付与订单状态](docs/stage-05-order-lifecycle.md) | 状态转换、所有权、库存回补 | 查看订单、支付或取消 | `stage-5` |
<!-- stage-table -->

### 推荐阅读顺序

| 顺序 | 操作 | 入口 |
| --- | --- | --- |
| 1 | 把应用跑起来 | [启动指南](docs/03-startup-guide.md) |
| 2 | 按标签启动、验证和修改 | 上面的阶段表 |
| 3 | 整理各模块如何串起来 | 每阶段的「新引入的概念」 |

第一次先从一次可观察的请求开始，再沿阶段文档跟进后端代码。

## 如何运行

```powershell
pnpm install --frozen-lockfile
Copy-Item apps/api/.env.example apps/api/.env
docker compose up -d --wait db
pnpm db:generate
pnpm db:migrate
pnpm db:seed
pnpm dev
```

打开 [拾物商店](http://127.0.0.1:5173)，检查商品列表和详情。已有本地配置时保留 `apps/api/.env`。

## 按阶段切换

```powershell
git tag --list 'stage-*'
git switch --detach stage-0
pnpm install --frozen-lockfile
git switch main
```

切换之前先保存自己的改动。每次切换后用当前标签的锁文件同步依赖；返回主分支后也执行同一条安装命令。

## 文档索引

- [重启后的启动顺序与排错](docs/03-startup-guide.md)
<!-- overview-links -->
- [阶段 0 · 工程与 HTTP](docs/stage-00-foundation.md)
- [阶段 1 · 商品与数据库](docs/stage-01-catalog.md)
- [阶段 2 · 注册与认证](docs/stage-02-auth.md)
- [阶段 3 · 购物车](docs/stage-03-cart.md)
- [阶段 4 · 结账与数据库事务](docs/stage-04-checkout.md)
- [阶段 5 · 模拟支付与订单状态](docs/stage-05-order-lifecycle.md)
<!-- stage-links -->
