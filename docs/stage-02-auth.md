# 阶段 2 · 注册与认证

对应快照为 `git switch --detach stage-2`。上一阶段为 `stage-1`。

此文按 `stage-2` 的内存令牌流程讲解。当前主线的刷新恢复流程见[架构说明](02-architecture.md#接口索引)。

## 一、本阶段目标

亲手完成一次注册、登录和受保护的 `GET /api/auth/me`，理解 Nest 如何把任意请求体转换成可信输入和已认证身份。

## 二、新引入的概念

### DTO 与 ValidationPipe

JSON 由浏览器发送，可以缺字段、传错误类型、多塞字段。TypeScript 类型编译后已擦除，所以 Nest 用装饰过的 DTO 和 `ValidationPipe` 在运行时验证数据。白名单与 `forbidNonWhitelisted` 给接口一个明确边界，客户端自己附加的属性会得到 400。

### 哈希、JWT 与 Guard

密码存储应能验证输入，且摘要带每次随机生成的盐。注册时哈希，登录时用同一算法重新派生并比较。成功后 JWT 签名让服务端验证身份完整性，令牌的 `sub` 是用户主键，有效期一小时。

```text
POST /auth/login → ValidationPipe → Controller → Service → Prisma / scrypt → 签发 JWT
GET /auth/me → AuthGuard 校验 Bearer JWT → 参数装饰器提取 sub → Service 查用户
```

## 三、关键文件讲解

- `src/auth/credentials.dto.ts` 对邮箱去首尾空白并转小写。数据库唯一索引处理并发注册，应用把重复错误翻译成 409。
- `src/auth/password.ts` 封装密码操作，注册和登录用相同派生参数。随机盐和原始摘要保存在服务器侧。
- `src/auth/auth.guard.ts` 在业务方法前校验签名、过期时间、签发方和受众。控制器只消费已验证的用户 ID。
- `apps/web/src/AuthDialog.tsx` 用提交和离开字段触发校验，并给密码管理器提供注册及登录用途。访问令牌仅保留在 React 状态，刷新页面后重新登录。

## 四、如何验证

按启动指南生成 Client、应用 `0002_accounts`、启动前后端。已有 `apps/api/.env` 时补上示例中的 `JWT_SECRET`。下面的注册邮箱自动变化，可以重复练习。

```powershell
$base = 'http://127.0.0.1:3000/api'
$body = @{ email = "learn-$([guid]::NewGuid())@shop.test"; password = 'Study-shop-2026!' } | ConvertTo-Json
$session = Invoke-RestMethod "$base/auth/register" -Method Post -ContentType 'application/json' -Body $body
$headers = @{ Authorization = "Bearer $($session.accessToken)" }
Invoke-RestMethod "$base/auth/me" -Headers $headers
Invoke-RestMethod "$base/auth/me"
```

带签名令牌的响应是用户 ID 和邮箱。最后一条应返回 401。将同一邮箱改成大写再注册应返回 409；传额外字段或短密码应返回 400。网页通过「登录 / 注册」可观察同一流程。

## 五、常见问题

**API 启动提示缺少签名密钥。** 旧的 `.env` 需手动合并示例新增的配置，已有数据库连接串继续保留。

**浏览器刷新后为何回到访客状态？** 本课程使用页面内存保管一小时访问令牌。刷新页面时该内存重建，重新登录后得到新的访问令牌。

## 六、本阶段文件变更清单

### 新增

| 文件 | 改动 |
| --- | --- |
| `apps/api/prisma/migrations/0002_accounts/migration.sql` | 创建用户表和数据库级唯一邮箱索引。 |
| `apps/api/src/auth/credentials.dto.ts` | 定义可用邮箱与密码格式，并在校验前清理邮箱。 |
| `apps/api/src/auth/password.ts` | 实现带随机盐的 scrypt 派生与比较。 |
| `apps/api/src/auth/auth.module.ts` | 配置 JWT 签发、验证与共享 Guard。 |
| `apps/api/src/auth/auth.service.ts` | 注册、校验密码、查询当前用户并构造无摘要的公开响应。 |
| `apps/api/src/auth/auth.controller.ts` | 声明注册、登录与当前用户 HTTP 接口。 |
| `apps/api/src/auth/auth.guard.ts` | 校验 Bearer 令牌并附上签名验证后的身份。 |
| `apps/api/src/auth/current-user-id.ts` | 在控制器参数处读取当前用户 ID。 |
| `apps/web/src/AuthDialog.tsx` | 实现登录、注册和表单错误反馈。 |
| `docs/stage-02-auth.md` | 记录本阶段的目标、原理、运行步骤与文件变更。 |

### 修改

| 文件 | 改动 |
| --- | --- |
| `apps/api/prisma/schema.prisma` | 加入账户模型。 |
| `apps/api/.env.example` | 补充本地 JWT 签名密钥配置。 |
| `apps/api/package.json` | 加入 JWT、DTO 校验与转换。 |
| `pnpm-lock.yaml` | 锁定本阶段认证依赖。 |
| `apps/api/src/main.ts` | 启用全局 ValidationPipe 和白名单策略。 |
| `apps/api/src/app.module.ts` | 导入 AuthModule。 |
| `packages/contracts/src/index.ts` | 加入公开用户和登录结果类型。 |
| `apps/web/src/api.ts` | 允许调用方显式传入 Bearer 令牌。 |
| `apps/web/src/App.tsx` | 在内存中持有登录态并渲染账号操作。 |
| `apps/web/src/styles.css` | 整理页头动作和表单间距。 |
| `README.md` | 增加阶段 2 的技术、效果和文档入口。 |
| `docs/03-startup-guide.md` | 记录 JWT 密钥配置及登录态行为。 |
