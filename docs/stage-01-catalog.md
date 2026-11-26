# 阶段 1 · 商品与数据库

对应快照为 `git switch --detach stage-1`。上一阶段为 `stage-0`。

## 一、本阶段目标

用 PostgreSQL 保存商品，跑一遍建库、生成 Client、应用迁移和写入种子数据。查看网页里的商品，再跟进 Controller → Service → Prisma → PostgreSQL。

## 二、新引入的概念

### Schema、迁移与 Client

Schema 描述应用查询的模型。一个变更会产生两种结果。

- `prisma generate` 从模型生成 TypeScript 可调用的 Client。
- `prisma migrate deploy` 按序执行尚未应用的 SQL，并把这次执行写入迁移记录。
- `prisma migrate dev` 用于本地修改 Schema 后生成迁移和检查差异。

迁移是数据库的版本历史，种子是可选的数据。演示商品用重复执行安全的 `upsert` 写入。

### Provider 与应用生命周期

一次 API 进程只需一个连接池。数据库模块导出 PrismaService，商品模块显式导入数据库模块。Nest 创建商品服务时根据构造参数注入同一个实例，关闭进程时执行 `$disconnect`。

## 三、关键文件讲解

- `prisma/schema.prisma` 声明商品模型。金额用整数分处理，库存用整数件。SQL 同时约束有效范围，这样通过别的数据库客户端写入也会遵守规则。
- `src/db/prisma.service.ts` 在 Nest 初始化时连接数据库。种子脚本独立运行，所以共享创建适配器的低层逻辑并拥有自己的连接生命周期。
- `src/products/products.service.ts` 用 `select` 定义对外响应；列表和详情都要求 `active: true`。未找到详情时抛出 Nest 404。
- `apps/web/src/Catalog.tsx` 分别获取列表、详情。目录规模很小，名称和分类筛选在前端完成。

## 四、如何验证

按[启动指南](03-startup-guide.md)启动。本阶段使用 Node 24 LTS；从阶段 0 切换时先检查 `node --version`，然后重新安装。安装后先生成 Client，数据库健康后再迁移和播种。

```powershell
Invoke-RestMethod http://127.0.0.1:5173/api/products
Invoke-RestMethod http://127.0.0.1:5173/api/products/ceramic-mug
'SELECT COUNT(*) FROM "Product";' | docker compose exec -T db psql -U shop -d shop
```

新数据库得到六行商品，`ceramic-mug` 详情价格为 `5900` 分。访问 `/api/products/missing-item` 得到 404。再运行一次 `pnpm db:seed`，商品数仍为六。练习在数据库里更新一件商品的描述，刷新详情对照变化。

## 五、常见问题

**Docker CLI 已安装但连接不上。** 用 `docker info` 检查 Server；本次环境最初是 Docker Desktop 尚未启动。首次拉取数据库镜像需要等待。

**为什么引入 Prisma 后用 Node 24？** Prisma 7 的安装脚本在 Node 26 发出支持范围提示。把运行时和 Node 类型一起固定在受支持的 24 主版本，减少一次升级引入的变量。

**为什么 pnpm 会提示 Prisma 的安装脚本被忽略？** pnpm 12 需要显式授权。这个阶段只为 Prisma CLI 和迁移引擎添加允许规则，方便学习者核对有安装副作用的依赖。

**为什么客户端刚生成，数据库仍说表不存在？** 代码生成与执行 SQL 是两条命令，按照生成、迁移、播种的顺序分别验证。

## 六、本阶段文件变更清单

### 新增

| 文件 | 改动 |
| --- | --- |
| `compose.yaml` | 启动 PostgreSQL 19.0，使用具名卷、回环端口和健康检查。 |
| `apps/api/prisma.config.ts` | 分开配置 CLI 的 Schema、迁移和连接串。 |
| `apps/api/prisma/schema.prisma` | 定义商品模型和 Client 生成路径。 |
| `apps/api/prisma/migrations/migration_lock.toml` | 声明迁移使用 PostgreSQL 方言。 |
| `apps/api/prisma/migrations/0001_catalog/migration.sql` | 创建商品表、唯一 slug 与库存金额约束。 |
| `apps/api/src/db/prisma-client.ts` | 为运行时和种子脚本提供连接适配器。 |
| `apps/api/src/db/prisma.service.ts` | 把数据库连接池纳入 Nest 生命周期。 |
| `apps/api/src/db/database.module.ts` | 向导入数据库模块的业务模块公开 PrismaService。 |
| `apps/api/src/db/seed.ts` | 按稳定 slug 初始化六件样品。 |
| `apps/api/src/products/products.module.ts` | 注册商品查询业务模块。 |
| `apps/api/src/products/products.controller.ts` | 提供公开目录与详情路由。 |
| `apps/api/src/products/products.service.ts` | 按上架状态查库，并选择公开字段。 |
| `apps/web/src/api.ts` | 统一 API 前缀和 HTTP 错误处理。 |
| `apps/web/src/money.ts` | 把整数分格式化为人民币显示值。 |
| `apps/web/src/Catalog.tsx` | 读取、筛选和查看商品详情。 |
| `apps/web/src/assets/catalog.png` | 保存 ImageGen 生成的本地六宫格示例商品图。 |
| `docs/stage-01-catalog.md` | 记录本阶段的目标、原理、运行步骤与文件变更。 |

### 修改

| 文件 | 改动 |
| --- | --- |
| `.gitignore` | 忽略每次由 Schema 生成的 Prisma Client。 |
| `.node-version` | 记录 Prisma 7 版本组合实测的 Node 24 LTS。 |
| `package.json` | 固定 Node 24 主版本并增加 Client 生成、迁移与种子命令。 |
| `apps/web/package.json` | 将开发服务器的 Node 类型对齐到 24 主版本。 |
| `pnpm-lock.yaml` | 记录 Prisma、PostgreSQL 适配器和环境配置依赖。 |
| `pnpm-workspace.yaml` | 明确允许 Prisma CLI 和原生迁移引擎的安装脚本。 |
| `apps/api/package.json` | 安装 Prisma 组件并定义 CLI 与种子命令。 |
| `apps/api/.env.example` | 提供本地数据库连接串。 |
| `apps/api/src/app.module.ts` | 导入商品模块。 |
| `apps/web/src/App.tsx` | 换成商店页头和商品目录。 |
| `apps/web/src/styles.css` | 添加响应式商品网格、页头和详情版式。 |
| `packages/contracts/src/index.ts` | 加入公开商品响应。 |
| `README.md` | 补上数据库启动、端口和本阶段索引。 |
| `docs/03-startup-guide.md` | 加入数据库准备、阶段间隔离和连接排错。 |
