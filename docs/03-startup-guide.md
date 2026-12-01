# 启动指南

## 前置环境

检查 `docker version` 和 `docker compose version`。Windows 上先启动 Docker Desktop，直到 `docker info` 返回 Server 信息。用本机源码调试时还需 Node.js 24 LTS 和 pnpm 12.23.0，实测 Node 补丁见根目录的 `.node-version`。

## 方式一 · 用 Docker 启动整个商城

第一次复制根目录的环境示例。已有配置时保留自己的文件。

```powershell
Copy-Item .env.example .env
docker compose up -d --build --wait
Invoke-RestMethod http://127.0.0.1:8080/api/health
```

打开 [容器版商城](http://127.0.0.1:8080)。健康路由返回 `success: true`，业务状态在 `data.status` 中显示为 `ok`。商品页面会显示种子目录。Compose 等 PostgreSQL 健康后启动 API，API 先运行迁移和种子，再开始监听。Caddy 最后启动，为页面和 `/api` 提供同一个访问地址。

用普通邮箱和 6 个字符的密码注册可体验顾客流程。示例环境的管理员是 `admin@shop.test`，密码读取根目录的 `.env` 中的 `ADMIN_PASSWORD`。种子脚本只创建缺失的管理员，重启会保留原密码。

## 方式二 · 容器运行 PostgreSQL 和 Redis，用源码调试

新开终端在仓库根目录执行。前两处配置分别用于 Compose 和本机 API，首次复制后可自行调整。

```powershell
pnpm install --frozen-lockfile
Copy-Item apps/api/.env.example apps/api/.env
docker compose up -d --wait db redis
pnpm db:generate
pnpm db:migrate
pnpm db:seed
pnpm dev
```

打开 [开发版商城](http://127.0.0.1:5173)。本机调试可在两个终端分别运行 `pnpm dev:api` 和 `pnpm dev:web`。已有 `apps/api/.env` 时合并 `JWT_SECRET` 与管理员设置和数据库端口，保留自己的数据库连接串。

当前主线的 Access Token 有效期十五分钟，Refresh Token 最长七天。Redis 保存会话及刷新令牌摘要。页面刷新时查询 `/api/auth/me`，访问令牌失效时前端自动调用 `/api/auth/refresh`，成功后重试一次。退出会删除 Redis 会话并清除两个 Cookie。升级后重新登录一次。开发版 5173 和容器版 8080 分别登录。查看历史阶段时，以对应标签中的启动指南为准。

## 服务和验证

| 服务 | 本机环境 | 容器版 |
| --- | --- | --- |
| PostgreSQL | 127.0.0.1:54329 | Compose 内是 `db:5432` |
| Redis | 127.0.0.1:63799 | Compose 内是 `redis:6379` |
| NestJS API | 127.0.0.1:3000 | Compose 内是 `api:3000` |
| 店面 | 127.0.0.1:5173（Vite） | 127.0.0.1:8080（Caddy） |

开发终端按 Ctrl+C 停止进程。用 `docker compose stop` 停止本项目的容器，用 `docker compose up -d --wait` 重启。数据库数据在具名卷中，停止容器后仍可保留。

### 调试断点

```powershell
pnpm db:generate
pnpm --filter @shop/api build
```

停止正在占用 3000 的本机 API，在 VS Code 中选择「调试 NestJS（先构建）」，在[订单服务](../apps/api/src/modules/orders/orders.service.ts)打断点并发起一次结账。

## 切换阶段与排错

- **切换标签**。使用该标签的启动指南和锁文件。为早期 Schema 单独保留数据时，先停掉正在使用 54329 的本项目数据库，再通过 `docker compose -p nest-shopping-stage-1 up -d --wait db` 用独立卷启动。再次切换前，用相同 `-p` 停止对应容器。
- **连不到 Docker 引擎**。启动 Docker Desktop，确认 `docker info` 的 Server 部分可读。
- **数据库连接失败**。本机 API 的主机和端口应与 Compose 发布地址一致。容器内用服务名 `db` 与内部端口 5432。
- **API 提示缺少密钥**。容器使用根目录 `.env`，本机 API 使用 `apps/api/.env`。确认已复制正确的样例。
- **Client 或表不存在**。重新执行 `pnpm db:generate` 和 `pnpm db:migrate`。通过 `docker compose logs api` 查看容器初始化阶段的迁移日志。
- **8080、54329 或 5173 已被占用**。Compose 端口用 `WEB_PORT` 和 `DB_PORT` 调整，开发端口在 Vite 配置中修改。若改变数据库发布端口，同时改本机连接串。
