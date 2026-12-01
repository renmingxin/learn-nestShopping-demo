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

## 源码目录

```text
apps/web/src/
├── main.tsx                React 挂载与全站主题
├── app/                    页面组合与全局样式
├── features/
│   ├── auth/               登录弹窗与会话恢复
│   ├── catalog/            商品目录、详情与配图
│   ├── cart/               购物车与结账表单
│   ├── orders/             我的订单与订单操作
│   └── admin/              商品管理界面
└── shared/                 HTTP 客户端与金额格式化

apps/api/src/
├── main.ts                 应用启动、全局管道、拦截器与过滤器
├── app.module.ts           注册各业务模块
├── modules/                auth、cart、health、orders、products
├── database/               Prisma 连接、事务重试与种子脚本
├── common/                 跨模块复用的过滤器、拦截器与校验辅助
└── generated/              Prisma 根据 Schema 生成的客户端
```

阅读后端时，从 `modules/<业务>/` 下的 Controller 开始，跟进同目录的 Service，再看调用的 Prisma 查询。请求校验写在各业务的 `dto/`。按接口找代码可用[源码导航](docs/02-architecture.md#源码导航)。

以上是当前主线目录。分阶段学习时，文件路径以对应 Git 标签和阶段文档为准。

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
| 1 | 把应用跑起来 | [如何运行](#如何运行) |
| 2 | 按标签启动、验证和修改 | 上面的阶段表 |
| 3 | 关联产品规则、请求链和数据模型 | [产品文档](docs/01-PRD.md)与[架构说明](docs/02-architecture.md) |

第一次先运行一个请求，再沿阶段文档读后端代码。全局架构适合在熟悉几个请求后回看。

## 如何运行

先打开 Docker Desktop，在 PowerShell 进入项目根目录。`docker info` 能显示 `Server` 信息后就可以启动。

```powershell
Set-Location 'H:/code/nest-shopping'
docker info
```

### 方式一 · 用 Docker 启动整个商城

第一次体验购物流程时用这种方式。第一条命令只在 `.env` 缺失时复制样例，已有配置会保留。

```powershell
if (!(Test-Path '.env')) { Copy-Item '.env.example' '.env' }
docker compose up -d --build --wait
Invoke-RestMethod 'http://127.0.0.1:8080/api/health'
```

Compose 先启动 PostgreSQL。数据库就绪后，API 应用迁移、写入种子数据，再启动 NestJS。API 就绪后，Caddy 提供网页和 `/api` 入口。健康接口应返回 `success: true` 和 `data.status: "ok"`。

打开 [拾物商店](http://127.0.0.1:8080)。用邮箱和 6 个字符的密码注册后，可以体验加购、下单和模拟支付。用样例配置启动时，管理员邮箱为 `admin@shop.test`，初始密码见根目录 `.env` 的 `ADMIN_PASSWORD`。

### 方式二 · 用本机源码调试

使用 `.node-version` 中的 Node.js 24.22.3 和 pnpm 12.23.0。PostgreSQL 由 Docker 运行，Vite 和 NestJS 在本机运行，方便看日志、改代码和打断点。

```powershell
node --version
pnpm --version
pnpm install --frozen-lockfile
if (!(Test-Path 'apps/api/.env')) { Copy-Item 'apps/api/.env.example' 'apps/api/.env' }
docker compose up -d --wait db redis
pnpm db:generate
pnpm db:migrate
pnpm db:seed
pnpm dev
```

`db:generate` 根据 Schema 生成 Prisma Client，`db:migrate` 把表结构更新应用到 PostgreSQL，`db:seed` 写入用于练习的商品和管理员，`pnpm dev` 同时启动前后端。自定义过根目录 `.env` 的数据库端口或密码时，同步更新 `apps/api/.env` 的 `DATABASE_URL`。本机 API 的管理员配置也读取 `apps/api/.env`。

打开 [开发版商城](http://127.0.0.1:5173)，或访问 [NestJS 健康接口](http://127.0.0.1:3000/api/health) 检查后端。需要分别看日志时，可在两个终端各运行 `pnpm dev:api` 和 `pnpm dev:web`。

#### 开发版接口返回 502

Vite 会把 5173 端口上的 `/api` 请求转发到本机 3000 端口。先打开 [NestJS 健康接口](http://127.0.0.1:3000/api/health)。如果无法连接，查看开发终端中 NestJS 的启动日志。Docker 版的 API 通过 8080 端口访问，启动 Docker 版后仍需运行本机 NestJS 才能使用 5173 的开发代理。

如果启动日志提示 `does not provide an export named 'NestFactory'`，并确认 Console Ninja 改写了 NestJS 依赖，在编辑器里为当前工作区禁用该扩展，停止开发进程，然后在项目根目录恢复依赖并重启。

```powershell
pnpm install --frozen-lockfile --force
pnpm dev
```

### 日常重启和停止

- Docker 版在已有镜像时运行 `docker compose up -d --wait`。修改源码后，用 `docker compose up -d --build --wait` 重建镜像并启动。用 `docker compose ps` 查看状态，或用 `docker compose logs -f api` 跟踪后端日志。
- 本机开发在依赖和数据库均已初始化后，先运行 `docker compose up -d --wait db redis`，再运行 `pnpm dev`。本机 Redis 默认地址为 `redis://127.0.0.1:63799`，可在 `apps/api/.env` 设置 `REDIS_URL`。拉取含新迁移的代码后，在启动 `pnpm dev` 前执行 `pnpm db:generate` 和 `pnpm db:migrate`。
- 用 `Ctrl+C` 停止本机开发进程，用 `docker compose stop` 停止容器。数据库数据保存在 Docker 卷里，下次启动可继续使用。

更多端口配置、断点与排错见[启动指南](docs/03-startup-guide.md)。

## 登录会话

认证现使用十五分钟 Access Token、最长七天 Refresh Token 和 Redis 会话。升级后需要重新登录。刷新令牌每次使用都会轮换，退出删除当前会话，旧 JWT 随后无法访问受保护接口。完整步骤和关键代码见 [JWT 有状态认证学习手册](docs/JWT有状态认证学习手册.md)。

## 代码检查和格式化

在项目根目录执行。ESLint 按 `eslint.config.mjs` 检查常见代码问题，Prettier 按 `prettier.config.mjs` 统一缩进、换行和引号。

| 命令 | 用途 |
| --- | --- |
| `pnpm lint` | 检查前端、后端、共享包和 JavaScript 脚本 |
| `pnpm check` | 运行各应用原有的 TypeScript 类型检查 |
| `pnpm format:check` | 列出格式不统一的文件 |
| `pnpm exec prettier --write apps/api/src/main.ts` | 只格式化指定文件，把示例路径换成正编辑的文件 |
| `pnpm format` | 格式化整个项目的手写代码和文档 |
| `pnpm --filter @shop/api exec prisma format` | 用 Prisma 自带的格式化工具整理 `schema.prisma` |

在 Trae 或 VS Code 中打开商城根目录。安装 `esbenp.prettier-vscode` 和 `dbaeumer.vscode-eslint` 后，用 `Shift+Alt+F` 格式化当前文件。要保存时自动格式化，在工作区设置开启 `editor.formatOnSave`，并将 Prettier 设为默认格式化工具。Prisma Schema 使用 `Prisma.prisma` 扩展。各阶段标签使用它们各自的依赖和命令。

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
- [JWT 有状态认证学习手册](docs/JWT有状态认证学习手册.md)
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
