# 阶段 0 · 工程与 HTTP

对应快照为 `git switch --detach stage-0`。

## 一、本阶段目标

启动两个独立进程，并从浏览器发出一条 HTTP 请求。你会在 Network 面板和后端断点里看到同一次调用。

## 二、新引入的概念

### Workspace 与接口契约

一个业务功能会同时改到网页和 API。Workspace 让它们维护各自的依赖与脚本，同时在根目录共享一个锁文件。`workspace:*` 让两个应用从本地读取契约包；`import type` 在编译后被擦除，接口的真实响应仍由 HTTP 返回。

### Module、Controller 与代理

Nest 从 `AppModule` 建立依赖图，读取 `@Controller` 和 `@Get` 找到处理方法。把路由注册和启动逻辑分开，以后加一个业务模块时，入口仍只负责 HTTP 配置。

```text
页面点击 → fetch('/api/health') → Vite 同源代理 → Nest 路由 → JSON → React 状态
```

## 三、关键文件讲解

- `apps/api/src/main.ts` 调整的是所有路由通用的前缀、监听地址和关闭行为。ESM 运行时读取编译后的 `.js`，所以 TypeScript 本地导入也写 `.js`。
- `apps/api/src/health.controller.ts` 用 `@Get()` 把方法声明成 GET 路由。返回对象由 Nest 转成 JSON。
- `apps/web/vite.config.ts` 保留浏览器请求的相对路径，使网页能够在同源开发服务器上调用后端。
- `apps/web/src/App.tsx` 把加载、成功和异常放进状态，便于在 Network 面板观察 200、响应体及失败反馈。

## 四、如何验证

```powershell
pnpm install --frozen-lockfile
pnpm check
pnpm build
pnpm dev
```

另开终端查询直连和代理。两个请求都应返回 `status=ok`。

```powershell
Invoke-RestMethod http://127.0.0.1:3000/api/health
Invoke-RestMethod http://127.0.0.1:5173/api/health
```

打开 5173，在浏览器 Network 面板保留请求记录。点击「检查后端连接」并查看请求 URL、状态码和响应体。练习把 `@Get()` 改为 `@Get('ready')`，然后调整请求路径并观察两个 URL 的状态码。

## 五、常见问题

**为什么健康接口成功，Vite 页面却显示连接失败？** 直连和代理是两条可独立检查的路径。先对比上面的两个命令，然后看 Vite 终端中的代理日志和 3000 端口。

**为什么两个工作区的 TypeScript 主版本不同？** 前端使用 TypeScript 7 检查类型，Vite 转译。Nest CLI 和装饰器元数据的编译使用 TypeScript 6 的 JavaScript 工具链。Monorepo 允许在各应用范围内选择编译器。

## 六、本阶段文件变更清单

### 新增

| 文件 | 改动 |
| --- | --- |
| `.gitignore` | 管理生成物、依赖、凭证和编辑器文件。 |
| `.gitattributes` | 固定文本换行，帮助 Windows 和 Linux 使用同一配置。 |
| `.node-version` | 记录实测的 Node.js LTS 版本。 |
| `.vscode/launch.json` | 调试已构建的 NestJS 进程，并绑定 TypeScript 源映射。 |
| `package.json` | 提供工作区级别的启动、构建和类型检查。 |
| `pnpm-workspace.yaml` | 声明工作区包和严格的 peer 检查。 |
| `pnpm-lock.yaml` | 由 pnpm 记录依赖图和校验值。 |
| `README.md` | 建立阶段索引、端口表和快速启动入口。 |
| `docs/03-startup-guide.md` | 记录重启、停止和断点调试步骤。 |
| `apps/api/.env.example` | 给出本地监听地址和端口。 |
| `apps/api/package.json` | 固定 NestJS、编译器与 CLI 版本并提供运行命令。 |
| `apps/api/nest-cli.json` | 告诉 Nest CLI 源码位置，编译前清理输出。 |
| `apps/api/tsconfig.json` | 配置 Node ESM、严格检查、装饰器元数据与源映射。 |
| `apps/api/src/main.ts` | 加载本地环境变量、添加统一前缀并启动 HTTP 服务。 |
| `apps/api/src/app.module.ts` | 注册健康控制器，形成最小模块图。 |
| `apps/api/src/health.controller.ts` | 声明 GET 路由与 JSON 返回类型。 |
| `apps/web/package.json` | 固定 React、Vite、Ant Design 以及前端检查命令。 |
| `apps/web/tsconfig.json` | 使用浏览器 API 类型、JSX 和 bundler 模块解析。 |
| `apps/web/vite.config.ts` | 启用 React 插件和同源 API 开发代理。 |
| `apps/web/index.html` | 声明中文页面入口、移动视口和 React 挂载点。 |
| `apps/web/src/main.tsx` | 注入 Ant Design 主题与中文语言包。 |
| `apps/web/src/App.tsx` | 展示一次可手动触发的健康检查请求。 |
| `apps/web/src/styles.css` | 设置页面背景、内容宽度和状态反馈间距。 |
| `packages/contracts/package.json` | 用 types 条件仅公开契约类型入口。 |
| `packages/contracts/src/index.ts` | 定义健康接口 JSON 的公开形状。 |
| `docs/stage-00-foundation.md` | 记录本阶段的目标、原理、运行步骤与文件变更。 |
