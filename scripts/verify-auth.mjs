/** 在隔离的教学环境运行，验证 Redis 会话、刷新轮换和立即退出。 */
import assert from 'node:assert/strict';
import { createHash, createHmac, randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';

const requireApi = createRequire(
  new URL('../apps/api/package.json', import.meta.url),
);
const { createClient } = requireApi('redis');
const base = process.env.SHOP_API_URL ?? 'http://127.0.0.1:8080/api';
const origin = new URL(base).origin;
const redis = createClient({
  url: process.env.REDIS_URL ?? 'redis://127.0.0.1:63799',
});
redis.on('error', () => {});

/** 返回完整响应以检查真实状态码和 Set-Cookie，同时不输出令牌。 */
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

/** 测试只解码字段作断言，线上认证由 NestJS 验签。 */
function claims(token) {
  return JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString());
}

/** 构造一份已过期且签名正确的 Access Token，免去等待十五分钟。 */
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

await redis.connect();
const sessions = [];
try {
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

  const key = 'auth:session:' + sessions[0];
  const record = await redis.hGetAll(key);
  assert.equal(record.userId, first.user.id);
  assert.equal(
    record.refreshHash,
    createHash('sha256').update(first.refreshToken).digest('hex'),
  );
  assert.ok(!JSON.stringify(record).includes(first.refreshToken));
  await request('/auth/me', { token: first.accessToken });
  await request('/auth/me', { token: first.refreshToken, status: 401 });
  await request('/auth/refresh', {
    json: { refreshToken: first.accessToken },
    status: 401,
  });
  await request('/auth/me', {
    token: expiredAccessToken(first.accessToken),
    status: 401,
  });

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
  await request('/auth/refresh', {
    json: { refreshToken: first.refreshToken },
    status: 401,
  });
  assert.equal(await redis.exists(key), 0);
  await request('/auth/me', { token: rotated.accessToken, status: 401 });
  await request('/auth/me', { token: second.accessToken });

  await request('/auth/logout', { token: second.accessToken, json: {} });
  await request('/auth/me', { token: second.accessToken, status: 401 });
  await request('/auth/refresh', {
    json: { refreshToken: second.refreshToken },
    status: 401,
  });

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
  let cookies = browser.headers.getSetCookie();
  assert.equal(cookies.length, 2);
  assert.ok(
    cookies.every(
      (cookie) =>
        cookie.includes('HttpOnly') && cookie.includes('SameSite=Lax'),
    ),
  );
  const cookieHeader = cookies.map((cookie) => cookie.split(';')[0]).join('; ');
  const refreshCookie = cookies.find((cookie) =>
    cookie.startsWith('shop_refresh_'),
  );
  assert.ok(refreshCookie);
  sessions.push(claims(refreshCookie.split(';')[0].split('=')[1]).sid);
  await request('/auth/me', { headers: { ...headers, Cookie: cookieHeader } });
  await request('/auth/me', {
    headers: { ...headers, Cookie: cookieHeader, 'X-Shop-User': 'other-user' },
    status: 401,
  });
  await request('/auth/refresh', {
    headers: { ...headers, Cookie: cookieHeader, Origin: 'https://other.test' },
    json: {},
    status: 403,
  });
  const { response: refreshed } = await request('/auth/refresh', {
    headers: { ...headers, Cookie: refreshCookie.split(';')[0] },
    json: {},
  });
  cookies = refreshed.headers.getSetCookie();
  assert.equal(cookies.length, 2);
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
  for (const sid of sessions) await redis.del('auth:session:' + sid);
  await redis.close();
}
