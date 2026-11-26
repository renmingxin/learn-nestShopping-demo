# 启动指南

## 前置环境

用 `node --version` 和 `pnpm --version` 检查工具。实测工具链以根目录的 `.node-version` 和 `package.json#packageManager` 为准。若已有可用 npm，可用 `npm exec --package=pnpm@12.23.0 -- pnpm --version` 临时运行指定版本。

## 重启后的顺序

1. 安装当前标签锁定的依赖。首次启动或切换标签后运行 `pnpm install --frozen-lockfile`。
2. 运行 `pnpm dev`。看到 Nest 监听 3000 和 Vite 监听 5173 后打开页面。
3. 点击「检查后端连接」，看到 API 运行中即说明开发代理工作正常。

| 服务 | 地址 | 就绪验证 |
| --- | --- | --- |
| NestJS API | http://127.0.0.1:3000 | `Invoke-RestMethod http://127.0.0.1:3000/api/health` |
| Vite 前端 | http://127.0.0.1:5173 | 页面可打开，`/api/health` 同样返回 `ok` |

需要分开看日志时，在两个终端分别运行 `pnpm dev:api` 和 `pnpm dev:web`。在对应终端按 Ctrl+C 停止。

## 断点调试

运行 `pnpm --filter @shop/api build`，停止正在占用 API 端口的开发进程。在 VS Code 中选择「调试 NestJS（先构建）」，在健康路由里下断点，然后刷新请求。

## 排错

- **5173 已占用**。Vite 会报错并退出，先找出监听该端口的进程。
- **Vite 返回 502 或代理连接错误**。先直接访问 3000 的健康接口，再检查 Vite 代理目标。
- **运行标签的类型检查失败**。确认已经同步依赖，并通过 `pnpm check` 查看出错的工作区。
