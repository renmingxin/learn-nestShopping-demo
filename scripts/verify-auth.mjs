/**
 * 认证专项验收脚本：向真实 API 发请求，同时查询 Redis 确认会话状态。
 * 请在自己的教学环境执行；脚本不会创建隔离容器，会创建一个练习账号并保留它。
 * API 地址、Redis 地址、JWT_SECRET 必须属于同一环境，结束时清理已记录的测试会话。
 * 请求顺序覆盖注册/登录、用途隔离、过期、轮换、重放、并发、Cookie 和退出撤销。
 */
import assert from 'node:assert/strict';
import { createHash, createHmac, randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';

// redis 安装在 @shop/api 下。以其 package.json 为基准解析，遵守 pnpm 的工作区依赖边界。
const requireApi = createRequire(
  new URL('../apps/api/package.json', import.meta.url),
);
const { createClient } = requireApi('redis');
// 默认测试本机容器入口；源码调试可设置 SHOP_API_URL=http://127.0.0.1:3000/api。
const base = process.env.SHOP_API_URL ?? 'http://127.0.0.1:8080/api';
const origin = new URL(base).origin;
const redis = createClient({
  url: process.env.REDIS_URL ?? 'redis://127.0.0.1:63799',
});
// 为测试连接注册 error 监听，避免 EventEmitter 的 error 事件无人处理。
// 连接/命令的 Promise 错误仍会使脚本失败，不把可能带连接信息的事件内容直接打印。
redis.on('error', () => {});

/**
 * 测试请求助手：有 json 就发 POST，否则发 GET，并断言统一响应和真实状态一致。
 * status 表示期望状态，而非请求参数；token 放入 Bearer 头，headers 可模拟 Cookie 模式。
 * 返回原始 Response 检查 Set-Cookie，同时返回已解包的 data，不在日志中打印令牌。
 */
async function request(path, { status = 200, token, json, headers } = {}) {
  const response = await fetch(base + path, {
    method: json === undefined ? 'GET' : 'POST',
    headers: {
      ...(json === undefined ? {} : { 'Content-Type': 'application/json' }),
      ...(token ? { Authorization: 'Bearer ' + token } : {}),
      ...headers,
    },
    body: json === undefined ? undefined : JSON.stringify(json),
  });
  const envelope = await response.json();
  assert.equal(response.status, status, path + ' returned ' + response.status);
  assert.equal(envelope.statusCode, status);
  assert.equal(envelope.success, response.ok);
  return { response, data: envelope.data };
}

/**
 * JWT 的三段分别是 header.payload.signature，这里只解码第二段检查 sub/sid/type 等字段。
 * 解码不等于验签，仅用于测试已知由本 API 返回的数据，不能用这段代码实现线上认证。
 */
function claims(token) {
  return JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString());
}

/**
 * 用测试环境密钥重新签一份已过期 JWT，验证 API 真的检查 exp，免等十五分钟。
 * 保留原载荷其他字段，只把 exp 设到过去；HMAC 输入仍严格是 header.payload 两段。
 * 本方法只属于服务端测试脚本，浏览器绝不能获得签名密钥。
 */
function expiredAccessToken(token) {
  assert.ok(
    process.env.JWT_SECRET,
    'Configure JWT_SECRET for the expiration check',
  );
  const header = Buffer.from(
    JSON.stringify({ alg: 'HS256', typ: 'JWT' }),
  ).toString('base64url');
  const payload = Buffer.from(
    JSON.stringify({
      ...claims(token),
      exp: Math.floor(Date.now() / 1000) - 1,
    }),
  ).toString('base64url');
  const signature = createHmac('sha256', process.env.JWT_SECRET)
    .update(header + '.' + payload)
    .digest('base64url');
  return header + '.' + payload + '.' + signature;
}

// 先连接本次 API 使用的 Redis，后面的断言才能观察同一份会话数据。
await redis.connect();
// 收集本脚本创建的 sid，finally 中只删这些键，不清空其他人的会话或数据库。
const sessions = [];
try {
  // 场景一：新用户自动登录，再次登录得到不同 sid，验证两次登录是独立会话。
  const credentials = {
    email: 'auth-' + randomUUID() + '@shop.test',
    password: 'Shop26',
  };
  const { data: first } = await request('/auth/register', {
    status: 201,
    json: credentials,
  });
  sessions.push(claims(first.accessToken).sid);
  const { data: second } = await request('/auth/login', { json: credentials });
  sessions.push(claims(second.accessToken).sid);
  assert.notEqual(sessions[0], sessions[1]);
  assert.equal(first.expiresIn, 900);
  assert.ok(
    first.refreshExpiresIn <= 604800 && first.refreshExpiresIn > 604790,
  );
  assert.equal(claims(first.accessToken).type, 'access');
  assert.equal(claims(first.refreshToken).type, 'refresh');

  // 场景二：会话应属于正确用户，且保存的是刷新摘要，不应保存原始刷新 JWT。
  const key = 'auth:session:' + sessions[0];
  const record = await redis.hGetAll(key);
  assert.equal(record.userId, first.user.id);
  assert.equal(
    record.refreshHash,
    createHash('sha256').update(first.refreshToken).digest('hex'),
  );
  assert.ok(!JSON.stringify(record).includes(first.refreshToken));
  // 场景三：Access 能访问业务，Refresh 不能冒充 Access，Access 也不能拿来刷新。
  await request('/auth/me', { token: first.accessToken });
  await request('/auth/me', { token: first.refreshToken, status: 401 });
  await request('/auth/refresh', {
    json: { refreshToken: first.accessToken },
    status: 401,
  });
  // 场景四：即使签名正确，过期的 Access Token 也必须被拒绝。
  await request('/auth/me', {
    token: expiredAccessToken(first.accessToken),
    status: 401,
  });

  // 场景五：正常刷新产生不同的两种令牌，但 Refresh 的绝对截止时间不能后移。
  const { data: rotated } = await request('/auth/refresh', {
    json: { refreshToken: first.refreshToken },
  });
  assert.notEqual(rotated.refreshToken, first.refreshToken);
  assert.notEqual(rotated.accessToken, first.accessToken);
  assert.equal(
    claims(rotated.refreshToken).exp,
    claims(first.refreshToken).exp,
  );
  await request('/auth/me', { token: rotated.accessToken });
  // 场景六：重新提交已经消费过的旧 Refresh Token，撤销这个 sid 的整条会话。
  await request('/auth/refresh', {
    json: { refreshToken: first.refreshToken },
    status: 401,
  });
  assert.equal(await redis.exists(key), 0);
  await request('/auth/me', { token: rotated.accessToken, status: 401 });
  // 另一个 sid 应继续有效，验证重放处理没有误删用户的其他登录。
  await request('/auth/me', { token: second.accessToken });

  // 场景七：主动退出后，两种旧令牌都不能继续使用，即使它们的 exp 尚未到期。
  await request('/auth/logout', { token: second.accessToken, json: {} });
  await request('/auth/me', { token: second.accessToken, status: 401 });
  await request('/auth/refresh', {
    json: { refreshToken: second.refreshToken },
    status: 401,
  });

  // 场景八：并发提交同一个刷新令牌，一个成功，另一个触发严格重放撤销。
  // 因而最终会话不存在，第一次成功返回的候选令牌也不能继续访问业务。
  const { data: concurrent } = await request('/auth/login', {
    json: credentials,
  });
  const concurrentId = claims(concurrent.accessToken).sid;
  sessions.push(concurrentId);
  const responses = await Promise.all(
    [0, 1].map(() =>
      fetch(base + '/auth/refresh', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken: concurrent.refreshToken }),
      }),
    ),
  );
  assert.deepEqual(responses.map((res) => res.status).sort(), [200, 401]);
  assert.equal(await redis.exists('auth:session:' + concurrentId), 0);

  // 场景九：模拟本机浏览器的 Cookie 模式，登录 JSON 只有用户资料，凭证在响应头中。
  const headers = {
    'X-Shop-Session': 'cookie',
    Origin: origin,
    'Sec-Fetch-Site': 'same-origin',
  };
  const { response: browser, data: user } = await request('/auth/login', {
    headers,
    json: credentials,
  });
  assert.ok(user.id && !user.accessToken && !user.refreshToken);
  // 场景十：检查 Set-Cookie 头是否符合 HttpOnly 和 SameSite=Lax 规范。
  let cookies = browser.headers.getSetCookie();
  assert.equal(cookies.length, 2);
  assert.ok(
    cookies.every(
      (cookie) =>
        cookie.includes('HttpOnly') && cookie.includes('SameSite=Lax'),
    ),
  );
  // Node fetch 不会像浏览器一样自动维护 Cookie，这里手动保留 name=value 用于后续请求。
  // HttpOnly/SameSite 等 Set-Cookie 属性不能原封不动放进 Cookie 请求头。
  const cookieHeader = cookies.map((cookie) => cookie.split(';')[0]).join('; ');
  const refreshCookie = cookies.find((cookie) =>
    cookie.startsWith('shop_refresh_'),
  );
  assert.ok(refreshCookie);
  // 场景十一：检查 Refresh Cookie 能正常工作，不会被浏览器删除。
  sessions.push(claims(refreshCookie.split(';')[0].split('=')[1]).sid);
  await request('/auth/me', { headers: { ...headers, Cookie: cookieHeader } });
  // 页面记录的用户与 Cookie 身份不一致时拒绝，防止切换账号后旧页面提交到新账号。
  await request('/auth/me', {
    headers: { ...headers, Cookie: cookieHeader, 'X-Shop-User': 'other-user' },
    status: 401,
  });
  // Origin 不一致时先返回 403，不能消费有效的刷新令牌。
  await request('/auth/refresh', {
    headers: { ...headers, Cookie: cookieHeader, Origin: 'https://other.test' },
    json: {},
    status: 403,
  });
  // 只带 Refresh Cookie 也能续期，模拟 Access Cookie 已到期被浏览器删除的情况。
  const { response: refreshed } = await request('/auth/refresh', {
    headers: { ...headers, Cookie: refreshCookie.split(';')[0] },
    json: {},
  });
  cookies = refreshed.headers.getSetCookie();
  assert.equal(cookies.length, 2);
  // 带轮换后的 Cookie 退出，检查两个清除头和 Redis 撤销对旧 Access Cookie 的影响。
  const { response: signedOut } = await request('/auth/logout', {
    headers: {
      ...headers,
      Cookie: cookies.map((cookie) => cookie.split(';')[0]).join('; '),
    },
    json: {},
  });
  assert.equal(signedOut.headers.getSetCookie().length, 2);
  await request('/auth/me', {
    headers: { ...headers, Cookie: cookieHeader },
    status: 401,
  });
  console.log(
    'Redis 会话、摘要、过期、轮换、重放、并发、Cookie 与退出撤销验收通过。',
  );
} finally {
  // 即使某条断言失败也尽量清理已记录的测试会话，并关闭脚本持有的 Redis 连接。
  for (const sid of sessions) await redis.del('auth:session:' + sid);
  await redis.close();
}
