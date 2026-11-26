# 拾物商店交付与验收

项目用七个可以回放的 Git 快照，把商品、账号、购物车、结账、订单和管理端依次接入。最短上手路线见 [README](README.md)，使用场景和验收条件见 [产品需求文档](docs/01-PRD.md)。

## 技术版本与取舍

| 组件 | 最终版本 |
| --- | --- |
| Node.js / pnpm | 24.22.3 LTS / 12.23.0 |
| React / Vite / Ant Design | 19.3.1 / 8.3.8 / 6.7.2 |
| TypeScript | 前端 7.0.2，后端 6.0.3 |
| NestJS / Prisma | 12.6.2 / 7.10.1 |
| PostgreSQL / Caddy | 19.0 / 2.11.7 |

直接依赖按 2026-11-26 的官方 npm Registry 版本与兼容信息选择并锁定。第 0 阶段验证过 Node 26 LTS，接入 Prisma 时按其运行时支持范围改用 Node 24 LTS。Prisma 的 `latest` 当天指向 8.0 候选版，课程使用 7.10.1 正式版，配套 Client 和 PostgreSQL 适配器同版。[Node.js 发布线](https://nodejs.org/en/about/previous-releases)、[Prisma 7 系统要求](https://www.prisma.io/docs/orm/v7/reference/system-requirements)、[Prisma 发布状态](https://www.prisma.io/docs/orm/release-status)

前端用 TypeScript 7 检查类型、Vite 转译。后端在 TypeScript 6 上保留 Nest CLI 使用的 JavaScript 编译器 API 和装饰器元数据。单独的工作区版本让两个应用各自选择适合的编译器。[TypeScript 7 发布说明](https://devblogs.microsoft.com/typescript/announcing-typescript-7-0/)

最终锁文件定向更新 Prisma CLI 间接依赖 Effect 到 3.22.5。该次 `pnpm audit` 对最终依赖图返回 0 条已知公告。[Effect 安全公告](https://github.com/advisories/GHSA-7589-6fvf-x4pw)

## 本机源码与数据库验证记录

验证使用 Windows 上的 Node 和 Docker Desktop 的 Linux PostgreSQL 19.0。阶段 0–6 均运行类型检查、生产构建及 HTTP 验证。

| 标签 | 已验证结果 |
| --- | --- |
| `stage-0` | Nest CLI 热重载、Vite 页面、直连与同源代理健康接口 |
| `stage-1` | 商品迁移、种子、列表和详情，缺失商品返回 404 |
| `stage-2` | 注册与登录、未认证 401、重复邮箱 409、非法字段 400 |
| `stage-3` | 购物车增改删、金额计算、两个账号的数据隔离 |
| `stage-4` | 同键并发只创建一单、争抢库存一成一败、失败方购物车保留 |
| `stage-5` | 重复取消一次回补、模拟支付幂等、跨账号详情 404 |
| `stage-6` | 角色权限 403、改价与下架、库存旧值冲突、历史订单快照 |

Prisma 对已迁移数据库与最终 Schema 的比较返回 `No difference detected`。静态检查覆盖 48 份手写 TypeScript / JavaScript 源文件和 96 个命名方法、函数与构造器，均有中文文件头或方法注释。JSON 配置、锁文件和素材的作用记录在对应阶段的文件变更清单中。

## 容器和浏览器验收

- Docker Compose 在空卷上构建并启动 PostgreSQL、NestJS 和 Caddy，运行六个迁移。通过 Caddy 运行 `pnpm smoke`，校验权限、购物车、并发结账、库存回补及历史订单快照。
- 使用本机 Chrome 检查 1280 与 390 像素宽度的页面，并在容器版完成注册、加购、结账、模拟支付和管理员新增商品。
- 停止并重新启动验证实例，确认用户、订单、商品的行数仍为 5、3、8，健康接口恢复为 `ok`。
- 交付时在默认端口 8080 启动了单独的本机实例，初始化六件商品及样例管理员。上面的自动验收使用独立数据库卷。

## 示例商品摄影

本地素材为 [catalog.png](apps/web/src/assets/catalog.png)，使用内置 ImageGen 生成。六件示例商品共用图集，由 CSS 选取对应图块。

<details>
<summary>生成提示词</summary>

Use case: product-mockup. A landscape 3-column, 2-row contact sheet of SIX distinct independent edge-to-edge catalog product photographs in exactly equal cells, no borders or gutters. Top row left to right: cream speckled ceramic mug with handle on beige paper, folded natural canvas tote with handles on warm gray fabric, sage green linen hardcover notebook on sand-colored table. Bottom row left to right: small forest-green metal dome desk lamp on terracotta surface, blue-gray ceramic shallow plate on oak, brushed stainless insulated bottle with charcoal lid on a muted olive surface. One centered object per cell, soft diffuse side lighting, realistic tactile materials, angled editorial still lifes, elegant muted colors. Clear straight boundaries at exact thirds and half, absolutely no item crosses a cell edge. No letters, logos, watermark, people, inset frames, or borders.

</details>
