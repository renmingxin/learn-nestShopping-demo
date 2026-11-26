# 启动指南

## 前置环境

检查 `node --version`、`pnpm --version` 和 `docker version`。实测工具链记录在根目录的 `.node-version` 和 `package.json#packageManager`。Windows 用户先启动 Docker Desktop，直到 `docker info` 能返回 Server 信息。已有 npm 时可通过 `npm exec --package=pnpm@12.23.0 -- pnpm --version` 临时运行指定版本。

## 重启后的顺序

在仓库根目录执行。首次运行时复制配置文件；以后保留本地配置。

```powershell
pnpm install --frozen-lockfile
Copy-Item apps/api/.env.example apps/api/.env
docker compose up -d --wait db
pnpm db:generate
pnpm db:migrate
pnpm db:seed
pnpm dev
```

| 服务 | 地址 | 就绪验证 |
| --- | --- | --- |
| PostgreSQL | 127.0.0.1:54329 | `docker compose ps db` 显示 healthy |
| NestJS API | http://127.0.0.1:3000 | `Invoke-RestMethod http://127.0.0.1:3000/api/products` 返回种子商品 |
| Vite 前端 | http://127.0.0.1:5173 | 可以浏览目录和打开商品详情 |

已有 `apps/api/.env` 时合并 `JWT_SECRET`。登录令牌保存在页面内存中，刷新后可重新登录。

开发进程停止用 Ctrl+C。数据库可用 `docker compose stop db` 停止，重新运行 `docker compose up -d --wait db` 会复用数据卷。也可以用两个终端分别运行 `pnpm dev:api` 和 `pnpm dev:web`。

## 切换标签时保留练习数据

Prisma 迁移记录跟随数据库。向后切换到早期标签时，可以为该标签新建 Compose 项目和数据库卷。先停止占用 54329 的本项目数据库，再用 `docker compose -p nest-shopping-stage-1 up -d --wait db` 启动单独的练习库。切回原项目之前，用同一个 `-p` 停掉练习库。已有卷可重复启动。标签改变依赖或 Schema 时重新执行安装和生成命令。

## 断点调试

执行 `pnpm db:generate` 和 `pnpm --filter @shop/api build`，停止占用 3000 的开发进程。打开 VS Code，选择「调试 NestJS（先构建）」，在商品控制器或服务里打断点，再发请求。

## 排错

- **Docker 提示找不到引擎管道**。先启动 Docker Desktop，再用 `docker info` 确认服务端可访问。
- **54329 被占用**。设定 `DB_PORT` 再启动容器，同时修改 `apps/api/.env` 的连接端口。
- **数据库能连接但商品接口报表不存在**。运行 `pnpm db:migrate`，再运行 `pnpm db:seed`。
- **构建找不到 generated/prisma**。每次安装或切换到不同的 Schema 后，先运行 `pnpm db:generate`。
- **Vite 代理连接失败**。先直连 3000，再检查 Vite 日志。排查监听端口时可以用 PowerShell 的 `Get-NetTCPConnection -State Listen`。
