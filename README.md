# 拾物商店

一个用真实购物流程学习 NestJS 的 TypeScript 全栈项目。打开阶段文档时，可以切换到对应的 Git 标签，运行该阶段的代码。

## 技术栈

| 层 | 技术 |
| --- | --- |
| 工作区 | pnpm Workspace 12.23.0，Node.js 24.22.3 LTS |
| 前端 | React 19.3.1、TypeScript 7.0.2、Vite 8.3.8、Ant Design 6.7.2 |
| 后端 | NestJS 12.6.2、TypeScript 6.0.3、Express |
| 数据库与容器 | PostgreSQL 19.0、Prisma 7.10.1、Docker Compose、Caddy 2.11.7 |
| 接口契约 | `@shop/contracts` 共享 TypeScript 类型 |

## 目录与端口

| 目录 | 职责 | 开发端口 |
| --- | --- | --- |
| `apps/web` | 页面、用户交互、请求 API | 5173 |
| `apps/api` | HTTP 路由、应用配置 | 3000 |
| `packages/contracts` | 对外响应的类型 | — |
| `apps/api/prisma` | 数据模型和迁移历史 | 54329（数据库的本机端口） |
| `docker` | Caddy 静态站点与反向代理 | 8080（容器版网页） |

## 分阶段学习路线

| 阶段 | 主题 | 新概念 | 可运行效果 | 标签 |
| --- | --- | --- | --- | --- |
| 0 | [工程与 HTTP](docs/stage-00-foundation.md) | Workspace、Nest 路由、Vite 代理 | 页面检查 API 连通性 | `stage-0` |
| 1 | [商品与数据库](docs/stage-01-catalog.md) | Schema、迁移、种子数据 | 从 PostgreSQL 浏览商品和详情 | `stage-1` |
| 2 | [注册与认证](docs/stage-02-auth.md) | ValidationPipe、scrypt、JWT、Guard | 注册登录和访问受保护接口 | `stage-2` |
| 3 | [购物车](docs/stage-03-cart.md) | 关系、联合主键、用户隔离 | 改变数量或移除个人购物车条目 | `stage-3` |
| 4 | [结账与数据库事务](docs/stage-04-checkout.md) | 整数金额、快照、可串行化事务、幂等键 | 下单扣库，重复提交复用订单 | `stage-4` |
| 5 | [模拟支付与订单状态](docs/stage-05-order-lifecycle.md) | 状态转换、所有权、库存回补 | 查看订单、支付或取消 | `stage-5` |
| 6 | [商品管理与 Docker 交付](docs/stage-06-admin-docker.md) | 角色授权、库存比较更新、镜像与反向代理 | 管理员维护商品，全栈容器启动 | `stage-6` |
<!-- stage-table -->

### 推荐阅读顺序

| 顺序 | 操作 | 入口 |
| --- | --- | --- |
| 1 | 把应用跑起来 | [启动指南](docs/03-startup-guide.md) |
| 2 | 按标签启动、验证和修改 | 上面的阶段表 |
| 3 | 关联产品规则、请求链和数据模型 | [产品文档](docs/01-PRD.md)与[架构说明](docs/02-architecture.md) |

第一次先运行一个请求，再沿阶段文档读后端代码。全局架构适合在熟悉几个请求后回看。

## 如何运行

```powershell
Copy-Item .env.example .env
docker compose up -d --build --wait
```

打开 [拾物商店](http://127.0.0.1:8080)，用自己的邮箱注册或者按本地样例登录管理员。已有 `.env` 时保留自己的配置。本地部署使用模拟支付。需要断点与热更新时，按[启动指南](docs/03-startup-guide.md)运行源码版。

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
- [产品需求文档](docs/01-PRD.md)
- [请求与数据设计](docs/02-architecture.md)
- [选版与端到端验收记录](overview.md)
<!-- overview-links -->
- [阶段 0 · 工程与 HTTP](docs/stage-00-foundation.md)
- [阶段 1 · 商品与数据库](docs/stage-01-catalog.md)
- [阶段 2 · 注册与认证](docs/stage-02-auth.md)
- [阶段 3 · 购物车](docs/stage-03-cart.md)
- [阶段 4 · 结账与数据库事务](docs/stage-04-checkout.md)
- [阶段 5 · 模拟支付与订单状态](docs/stage-05-order-lifecycle.md)
- [阶段 6 · 商品管理与 Docker 交付](docs/stage-06-admin-docker.md)
<!-- stage-links -->
