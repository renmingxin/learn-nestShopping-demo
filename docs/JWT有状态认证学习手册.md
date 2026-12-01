# JWT 有状态认证学习手册

NestJS · Refresh Token · Redis · React

对应拾物商店当前主线源码 / 2026 年 12 月 1 日

本手册从登录请求出发，跟踪令牌签发、Cookie 保存、Redis 会话检查、自动续期和退出撤销。先把项目启动，再按各节的源码位置打断点，可以把前后端请求串起来。

建议先读第一至七节，理解后端认证链路，再读第八至十节连接前端续期与退出，最后跟着第十一节动手验证。

### 本次实现的效果

| 对象          | 作用                             | 有效期             |
| ------------- | -------------------------------- | ------------------ |
| Access Token  | 访问购物车、订单和管理接口       | 最多 15 分钟       |
| Refresh Token | 换取下一组令牌，每次使用后轮换   | 登录起最多 7 天    |
| Redis 会话    | 确认该次登录仍有效，支持立即撤销 | 同一个七天截止时间 |

### 先读懂这五步

1. 登录时校验密码，生成 sid，签发两种 JWT，把会话和刷新摘要写入 Redis。
2. 浏览器把两种令牌保存在 HttpOnly Cookie，页面保存公开用户资料。
3. 业务请求先验 Access Token，再按 sid 检查 Redis。
4. Access Token 到期后，使用 Refresh Token 轮换，再重试原请求一次。
5. 退出时删除 Redis 会话并清除 Cookie，旧令牌后续请求返回 401。

有状态体现在 Redis 会话检查。每次认证会多一次 Redis 查询，服务端因此能够决定这次登录是否继续有效。

```mermaid
sequenceDiagram
    participant B as 浏览器
    participant A as NestJS
    participant P as PostgreSQL
    participant R as Redis
    B->>A: POST /auth/login
    A->>P: 查询用户并核对密码
    A->>A: 生成 sid 和两种 JWT
    A->>R: 保存会话和 Refresh Token 摘要并设置 TTL
    A-->>B: 两个 HttpOnly Cookie 和公开用户资料
    B->>A: GET /auth/me 或业务请求
    A->>A: 验证 Access Token
    A->>R: 根据 sid 检查会话
    A-->>B: 返回业务数据
    Note over B,A: Access Token 过期
    B->>A: 原请求返回 401 后调用 POST /auth/refresh
    A->>A: 验证 Refresh Token
    A->>R: 原子比较旧摘要并替换为新摘要
    A-->>B: 新 Access Token 和新 Refresh Token
    B->>A: 重试一次原请求
    B->>A: POST /auth/logout
    A->>R: 删除该 sid 的会话
    A-->>B: 清除两个 Cookie
```

| 路由                      | 凭证来源                                 | 成功结果                     |
| ------------------------- | ---------------------------------------- | ---------------------------- |
| `POST /api/auth/register` | 邮箱与密码                               | HTTP 201，创建用户和登录会话 |
| `POST /api/auth/login`    | 邮箱与密码                               | HTTP 200，创建登录会话       |
| `GET /api/auth/me`        | Access Cookie 或 Bearer                  | HTTP 200，公开用户资料       |
| `POST /api/auth/refresh`  | Refresh Cookie 或 JSON 的 `refreshToken` | HTTP 200，轮换两种令牌       |
| `POST /api/auth/logout`   | Cookie 或 Access Bearer                  | HTTP 200，撤销当前会话       |

代码片段来自当前工程，类方法片段需要在对应类中阅读。项目里的成功拦截器会把返回值放入 `data`，异常过滤器会保留真实 HTTP 状态码。

## 一 凭证和会话分别存在哪里

浏览器保存两种 JWT，Redis 保存会话，PostgreSQL 继续保存用户、商品和订单。JWT 的 sid 指向 Redis 中的一条登录记录。

| 位置          | 内容                                                                    |
| ------------- | ----------------------------------------------------------------------- |
| 浏览器 Cookie | 开发版使用 shop_session_5173 与 shop_refresh_5173。容器版按 8080 命名。 |
| JWT 载荷      | sub 是用户 ID，sid 是登录 ID，type 区分用途，jti 使每次签发都唯一。     |
| 后端环境变量  | JWT_SECRET 用于签名和验签，REDIS_URL 用于连接 Redis。                   |

| Redis 字段  | 含义                              |
| ----------- | --------------------------------- |
| 键名        | `auth:session:<sid>`              |
| userId      | 这次登录属于哪个用户              |
| refreshHash | 当前 Refresh Token 的 SHA256 摘要 |
| createdAt   | 创建会话的 Unix 秒数              |
| expiresAt   | 七天绝对截止时间的 Unix 秒数      |
| 键的 TTL    | Redis 到期后自动删除整个会话      |

SHA256 用于比较高熵令牌是否一致。用户密码继续使用原来的 scrypt 加盐摘要。JWT_SECRET 和密码都不写进 JWT。

两种 JWT 使用相同签名配置，但验签后必须继续检查 type。刷新接口只接受 refresh，业务 Guard 只接受 access。

## 二 先启动依赖

所有命令在 H:\code\nest-shopping 根目录执行。第一次进入有状态版本后重新登录，旧版 JWT 缺少 sid。

### 本机源码调试

```powershell
pnpm install --frozen-lockfile
docker compose up -d --wait db redis
pnpm db:generate
pnpm db:migrate
pnpm db:seed
pnpm dev
```

本机 API 读取 apps/api/.env。未设置 REDIS_URL 时默认连接下面的地址，自定义端口后在该文件中同步更新连接串。

```dotenv
REDIS_URL=redis://127.0.0.1:63799
```

### 整个容器版

```powershell
docker compose up -d --build --wait
# 打开 http://127.0.0.1:8080
```

| 服务       | 本机地址        | 容器内部地址   |
| ---------- | --------------- | -------------- |
| PostgreSQL | 127.0.0.1:54329 | db:5432        |
| Redis      | 127.0.0.1:63799 | redis:6379     |
| NestJS     | 127.0.0.1:3000  | api:3000       |
| 店面       | 127.0.0.1:5173  | 127.0.0.1:8080 |

Compose 等待 PostgreSQL 和 Redis 健康后启动 API。Redis 使用具名卷和 AOF，每次写入同步落盘，可观察会话在常规重启后的恢复行为，代价是额外磁盘写入。

## 三 登录时创建 Redis 会话

apps/api/src/modules/auth/auth.service.ts → issueSession

```typescript
private async issueSession(user: PublicUser): Promise<AuthSession> {
    const sessionId = randomUUID();
    const createdAt = Math.floor(Date.now() / 1000);
    const expiresAt = createdAt + refreshTokenTtlSeconds;
    const tokens = await this.signTokens(user, sessionId, expiresAt);
    await this.sessions.create(
      sessionId,
      { userId: user.id, createdAt, expiresAt },
      tokens.refreshToken,
    );
    return tokens;
  }
```

每次登录生成一个随机 sid。同一用户在多个设备登录时，各自拥有会话。createdAt、expiresAt 都使用秒，与 JWT 和 Redis 的时间单位对齐。

apps/api/src/modules/auth/session/session.service.ts → create

```typescript
async create(sessionId: string, session: LoginSession, refreshToken: string) {
    this.ensureReady();
    await this.client
      .multi()
      .hSet('auth:session:' + sessionId, {
        userId: session.userId,
        createdAt: String(session.createdAt),
        expiresAt: String(session.expiresAt),
        refreshHash: this.hash(refreshToken),
      })
      .expireAt('auth:session:' + sessionId, session.expiresAt)
      .exec();
  }
```

MULTI 将写字段和设置截止时间一起提交，避免留下没有 TTL 的会话。会话写入成功后，Controller 才向浏览器交付 JWT。

## 四 两种 JWT 怎样签发

apps/api/src/modules/auth/auth.service.ts → signTokens

```typescript
private async signTokens(
    user: PublicUser,
    sessionId: string,
    expiresAt: number,
  ): Promise<AuthSession> {
    const issuedAt = Math.floor(Date.now() / 1000);
    const remaining = expiresAt - issuedAt;
    if (remaining <= 0)
      throw new UnauthorizedException('会话已过期，请重新登录。');
    const expiresIn = Math.min(accessTokenTtlSeconds, remaining);
    const accessToken = await this.jwt.signAsync(
      { sub: user.id, sid: sessionId, type: 'access', iat: issuedAt },
      { expiresIn, jwtid: randomUUID() },
    );
    const refreshToken = await this.jwt.signAsync(
      { sub: user.id, sid: sessionId, type: 'refresh', iat: issuedAt },
      { expiresIn: remaining, jwtid: randomUUID() },
    );
    return {
      accessToken,
      refreshToken,
      expiresIn,
      refreshExpiresIn: remaining,
      user,
    };
  }
```

两种 JWT 使用不同的随机 jti，同一秒刷新也会生成不同令牌。iat 固定本轮签发时间，Refresh Token 的 exp 始终等于会话 expiresAt。

remaining 是剩余会话时间。接近七天截止时 Access Token 也会缩短。JwtModule 统一限定 HS256、issuer 和 audience，验签时使用相同约束。

## 五 Controller 直接设置 Cookie

apps/api/src/modules/auth/auth.controller.ts → sendSession

```typescript
private sendSession(
    res: Response,
    session: AuthSession,
    cookie?: BrowserSessionCookie,
  ) {
    if (!cookie) return session;
    // JWT 有效期用秒，Express 的 maxAge 用毫秒。
    res.cookie(cookie.name, session.accessToken, {
      ...cookie.options,
      maxAge: session.expiresIn * 1000,
    });
    res.cookie(cookie.refreshName, session.refreshToken, {
      ...cookie.options,
      maxAge: session.refreshExpiresIn * 1000,
    });
    return session.user;
  }
```

res.cookie 的 maxAge 使用毫秒，JWT 使用秒，所以这里乘以 1000。网页收到的 JSON data 只有用户资料。终端省略 X-Shop-Session 时，data 包含两种令牌和有效期。

| 属性     | 用法                                           |
| -------- | ---------------------------------------------- |
| httpOnly | 页面 JavaScript 无法直接读取 Cookie            |
| sameSite | 使用 lax，同时校验 Origin 和 Sec-Fetch-Site    |
| secure   | 本机回环 HTTP 入口允许调试，公开域名使用 HTTPS |
| path     | 两个 Cookie 均为 /，退出使用同名同属性清除     |

main.ts 中的 cookieParser() 解析请求头，随后直接在 request.cookies 中取值。令牌的完整性由 JWT 签名校验提供。

## 六 请求怎样验签和检查会话

apps/api/src/modules/auth/guards/auth.guard.ts → canActivate 中的验签

```typescript
let payload: { sub?: unknown; sid?: unknown; type?: unknown };
    try {
      payload = await this.jwt.verifyAsync(token);
    } catch {
      throw new UnauthorizedException(invalidSessionMessage);
    }
    if (
      typeof payload.sub !== 'string' ||
      typeof payload.sid !== 'string' ||
      payload.type !== 'access'
    ) {
      throw new UnauthorizedException(invalidSessionMessage);
    }
```

```typescript
await this.sessions.get(payload.sid, payload.sub);
request.auth = { sub: payload.sub, sid: payload.sid };
return true;
```

Guard 还核对 X-Shop-User，避免另一个标签页切换账号后，旧页面继续提交到新账号。管理员角色继续从 PostgreSQL 查询。

apps/api/src/modules/auth/session/session.service.ts → get

```typescript
async get(sessionId: string, userId: string): Promise<LoginSession> {
    this.ensureReady();
    const record = await this.client.hGetAll('auth:session:' + sessionId);
    if (
      record.userId !== userId ||
      Number(record.expiresAt) <= Date.now() / 1000
    ) {
      throw new UnauthorizedException('会话已失效，请重新登录。');
    }
    return {
      userId,
      createdAt: Number(record.createdAt),
      expiresAt: Number(record.expiresAt),
    };
  }
```

Redis 会话被删除后，仍在有效期内的 Access Token 也会被拒绝。已经通过 Guard、正在执行的事务按其事务规则完成。

## 七 刷新令牌怎样轮换

apps/api/src/modules/auth/auth.service.ts → refresh

```typescript
async refresh(refreshToken?: string): Promise<AuthSession> {
    if (!refreshToken) throw new UnauthorizedException('请重新登录。');
    const claims = await this.verifyToken(refreshToken, 'refresh');
    const session = await this.sessions.get(claims.sid, claims.sub);
    const user = await this.me(claims.sub);
    const tokens = await this.signTokens(user, claims.sid, session.expiresAt);
    await this.sessions.rotate(claims.sid, refreshToken, tokens.refreshToken);
    return tokens;
  }
```

先确认签名、用途和期限，再读取会话与当前用户。准备好新令牌后，Redis 原子替换旧摘要，成功才返回新令牌。

apps/api/src/modules/auth/session/session.service.ts → rotateRefreshToken

```lua
local currentHash = redis.call('HGET', KEYS[1], 'refreshHash')
if not currentHash then
  return 0
end
if currentHash ~= ARGV[1] then
  redis.call('DEL', KEYS[1])
  return -1
end
redis.call('HSET', KEYS[1], 'refreshHash', ARGV[2])
return 1
```

| 结果 | 含义                               |
| ---- | ---------------------------------- |
| 1    | 旧摘要匹配，新摘要已保存           |
| 0    | 会话过期或被撤销，返回 401         |
| -1   | 旧令牌重放，删除整条会话并返回 401 |

Lua 脚本在 Redis 内连续执行。同一个旧令牌在多个 API 进程中也只会成功一次。刷新会保留首次登录的七天截止时间。

## 八 前端遇到 401 怎样续期

apps/web/src/shared/api/client.ts → apiRequest 的自动重试

```typescript
const canRefresh = path === '/auth/me' || !path.startsWith('/auth/');
  if (response.status === 401 && canRefresh) {
    if (!pendingRefresh) pendingRefresh = renewSession();
    try {
      await pendingRefresh;
    } finally {
      pendingRefresh = undefined;
    }
    // 只重试一次。Guard 的 401 在业务执行前返回，表单请求可以安全重试。
    init.signal?.throwIfAborted();
    response = await fetch('/api' + path, request);
  }
```

只有 /auth/me 和业务接口会触发自动续期。登录、注册、刷新、退出自身的 401 直接交给页面。原请求最多重试一次，失败后由调用组件处理。

### 同一页面合并并发刷新

多个请求同时遇到 401 时，共用 pendingRefresh 这个 Promise。它完成后，浏览器自动携带 Cookie 中的新令牌，各请求再发送一次。

### 表单为什么可以重试

本项目认证失败在 Guard 中返回，Controller 和 Service 尚未执行业务。结账继续沿用原 requestId，也保留已有的幂等保护。已取消的原请求会检查 AbortSignal，避免重新发出。

## 九 多标签页怎样避免重复轮换

apps/web/src/shared/api/client.ts → renewSession

```typescript
async function renewSession() {
  /** 取得锁后重新检查 Cookie，上一位调用方可能已经完成续期。 */
  async function refreshIfNeeded() {
    const headers = { 'X-Shop-Session': 'cookie' };
    const probe = await fetch('/api/auth/me', {
      headers,
      credentials: 'same-origin',
    });
    if (probe.ok) return;
    if (probe.status !== 401)
      throw new ApiError(probe.status, '暂时无法检查登录状态。');
    const response = await fetch('/api/auth/refresh', {
      method: 'POST',
      headers,
      credentials: 'same-origin',
    });
    if (!response.ok)
      throw new ApiError(response.status, '登录续期失败，请重新登录。');
  }

  if (navigator.locks) {
    await navigator.locks.request('shop-session-refresh', refreshIfNeeded);
  } else {
    // 缺少 Web Locks 的浏览器仍合并同一页面内的刷新。
    await refreshIfNeeded();
  }
}
```

Web Locks 将同源标签页的续期排队。取得锁后先查询 /auth/me，上一位已经续好时，当前请求直接复用新的 Cookie。

缺少 Web Locks 的浏览器仍合并同一页面内的刷新，但两个标签页可能同时使用旧令牌。后端会按严格重放规则撤销会话，需要重新登录。

刷新响应丢失后，再次提交旧令牌也会要求重新登录。当前实现将这种边界写清楚，便于跟踪每次轮换的状态。

## 十 退出和手动撤销

apps/api/src/modules/auth/auth.service.ts → logout

```typescript
async logout(token: string | undefined, type: 'access' | 'refresh') {
    if (!token) return;
    let claims: TokenClaims;
    try {
      claims = await this.verifyToken(token, type, true);
    } catch (error) {
      if (error instanceof UnauthorizedException) return;
      throw error;
    }
    await this.sessions.revoke(claims.sid);
  }
```

Controller 先撤销 Redis 会话，再用 res.clearCookie 清除两种 Cookie。退出可以接受已经过期但签名有效的凭证，便于十五分钟后正常退出。

apps/api/src/modules/auth/session/session.service.ts → revoke

```typescript
async revoke(sessionId: string) {
    this.ensureReady();
    await this.client.del('auth:session:' + sessionId);
  }
```

### 在本地强制撤销自己的会话

```powershell
docker compose exec redis redis-cli --scan --pattern 'auth:session:*'
docker compose exec redis redis-cli TTL 'auth:session:<sid>'
docker compose exec redis redis-cli DEL 'auth:session:<sid>'
```

用自己的 sid 替换占位符后，/api/auth/me 会返回 401。另一次登录拥有独立 sid，仍可继续访问。当前实现提供本次登录的退出撤销，设备列表和全设备退出可以在后续课程扩展。

## 十一 终端跟着练一次

先在自己运行的环境注册练习账号，再用终端观察两种令牌。下面用 PowerShell 参数表保持每一步清楚。

```powershell
$base = 'http://127.0.0.1:8080/api'
$body = @{
  email = "learn-$([guid]::NewGuid())@shop.test"
  password = 'Shop26'
} | ConvertTo-Json
$options = @{
  Method = 'Post'
  ContentType = 'application/json'
  Body = $body
}
$login = Invoke-RestMethod "$base/auth/register" @options
$session = $login.data
$headers = @{ Authorization = "Bearer $($session.accessToken)" }
Invoke-RestMethod "$base/auth/me" -Headers $headers

$options.Body = @{
  refreshToken = $session.refreshToken
} | ConvertTo-Json
$next = Invoke-RestMethod "$base/auth/refresh" @options
$headers = @{ Authorization = "Bearer $($next.data.accessToken)" }
Invoke-RestMethod "$base/auth/me" -Headers $headers
Invoke-RestMethod "$base/auth/logout" -Method Post -Headers $headers
Invoke-RestMethod "$base/auth/me" -Headers $headers
```

最后一条应得到 401。新注册账号可重新练一遍，刷新两次时故意提交第一次的旧令牌，观察 Redis 会话被撤销。

### 统一响应仍然生效

```typescript
// 网页登录成功，HTTP 200
{ success: true, statusCode: 200, message: '请求成功',
  data: { id: '用户ID', email: '邮箱', role: 'CUSTOMER' } }
// 会话失效，HTTP 401
{ success: false, statusCode: 401,
  message: '会话已失效，请重新登录。', errors: [] }
```

## 十二 验收与故障排查

| 操作                    | 应观察到的结果                       |
| ----------------------- | ------------------------------------ |
| 正常登录                | Redis 新 sid，两个 HttpOnly Cookie   |
| 刷新页面                | /auth/me 恢复用户资料                |
| Access Token 过期       | /auth/refresh 轮换，再重试原请求一次 |
| Refresh Token 访问订单  | 用途不匹配，返回 401                 |
| 旧刷新令牌重放          | 返回 401，Redis 会话删除             |
| 同一旧令牌并发刷新      | 一个成功，一个 401，最终会话撤销     |
| 退出后用旧 Access Token | 会话已撤销，返回 401                 |
| Redis 连接不可用        | 无法确认会话时拒绝认证，通常返回 503 |
| 七天截止                | 需要重新登录，Redis 自动清理记录     |

### 项目中的自动验收

```powershell
pnpm check
pnpm lint
pnpm build
# 只在自己的教学环境执行，会创建练习账号
pnpm smoke
pnpm smoke:auth
```

smoke:auth 使用 SHOP_API_URL、REDIS_URL、JWT_SECRET，三者应属于同一个环境。默认通过 8080 访问容器 API，连接本机 63799 端口的 Redis，并读取 apps/api/.env 中的密钥。如果调试本机 3000 端口 API，先设置 `$env:SHOP_API_URL = 'http://127.0.0.1:3000/api'`。脚本检查真实接口、摘要、过期、轮换、重放、并发和退出撤销，构造过期 JWT 可免等十五分钟。脚本不会自动创建隔离容器，会留下一个练习账号，并在结束时清除自己创建的 Redis 会话。

常规重启可通过 AOF 恢复会话。清除 Redis 卷或丢失会话数据会要求重新登录。Redis 故障期间受保护接口无法认证。公开部署还需规划 Redis 访问控制、可用性、登录限流和密钥管理。

## 十三 关键代码阅读顺序

| 文件                            | 重点                         |
| ------------------------------- | ---------------------------- |
| auth/auth.controller.ts         | HTTP 入口、Cookie 与终端响应 |
| auth/auth.service.ts            | 登录创建、签发、刷新和退出   |
| auth/session/session.service.ts | Redis 连接、会话与原子轮换   |
| auth/session/browser-session.ts | 时间常量、Cookie 和来源检查  |
| auth/guards/auth.guard.ts       | 验签及 Redis 会话检查        |
| auth/auth.module.ts             | 签名参数与 Nest 依赖注册     |
| shared/api/client.ts            | 前端 401 续期与单次重试      |
| features/auth/useSession.ts     | 页面恢复账号与退出状态       |
| scripts/verify-auth.mjs         | 真实接口回归验收             |

auth/ 从 apps/api/src/modules/ 开始，前端 shared/ 和 features/ 从 apps/web/src/ 开始。源码和方法均有中文注释。先读 Controller，再看 Service，最后进入 Redis。

### 参考资料

- [JWT 验签与用途约束](https://www.rfc-editor.org/rfc/rfc8725)
- [刷新令牌轮换和重放](https://www.rfc-editor.org/rfc/rfc9700.html#section-4.14)
- [Redis Node.js 客户端](https://redis.io/docs/latest/develop/clients/nodejs/)
- [Redis 原子脚本](https://redis.io/docs/latest/develop/programmability/eval-intro/)
- [Express Cookie](https://expressjs.com/en/5x/api/response/)
- [Cookie 会话管理](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html)
