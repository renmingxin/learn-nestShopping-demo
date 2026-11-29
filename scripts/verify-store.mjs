/** HTTP 验收脚本。使用隔离的教学库运行，脚本会创建验证账号和订单。 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

/** 通过真实 HTTP 验证跨请求约束，无需测试进程直接连接数据库。 */
async function verify(base) {
  /** 状态码和响应一起断言，定位错误时保留发生失败的路由。 */
  async function request(path, { method = 'GET', body, token, status = 200 } = {}) {
    const headers = {};
    if (token) headers.Authorization = 'Bearer ' + token;
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    const response = await fetch(base + path, {
      method, headers, body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(20000),
    });
    const envelope = await response.json();
    assert.ok(
      (Array.isArray(status) ? status : [status]).includes(response.status),
      method + ' ' + path + ' expected ' + status + ' got ' + response.status +
      (response.ok ? '' : ' ' + JSON.stringify(envelope)),
    );
    assert.equal(envelope.success, response.ok, path);
    assert.equal(envelope.statusCode, response.status, path);
    assert.ok(typeof envelope.message === 'string' && envelope.message.length > 0, path);
    if (response.ok) {
      assert.ok(Object.hasOwn(envelope, 'data'), path);
      return { status: response.status, payload: envelope.data };
    }
    assert.ok(Array.isArray(envelope.errors) && envelope.errors.every((error) => typeof error === 'string'), path);
    return { status: response.status, payload: envelope };
  }

  assert.deepEqual((await request('/health')).payload, { status: 'ok', service: 'nest-shopping-api' });
  await request('/nonexistent-route', { status: 404 });

  const password = 'Shop26';
  const email = 'qa-' + randomUUID() + '@shop.test';
  const secondEmail = 'qa-' + randomUUID() + '@shop.test';
  const credentials = { email, password };
  for (const invalidPassword of ['12345', '1234567']) {
    const { payload: failure } = await request('/auth/register', {
      method: 'POST', body: { email, password: invalidPassword }, status: 400,
    });
    assert.equal(failure.message, '请求参数校验失败。');
    assert.ok(failure.errors.includes('注册密码必须恰好是 6 个字符。'));
  }
  const { payload: session } = await request('/auth/register', {
    method: 'POST', body: credentials, status: 201,
  });
  const token = session.accessToken;
  assert.equal(session.user.email, email);
  assert.ok(!('passwordHash' in session.user));
  const { payload: me } = await request('/auth/me', { token });
  assert.equal(me.id, session.user.id);
  await request('/auth/me', { status: 401 });
  await request('/auth/me', { token: 'bad.token', status: 401 });
  await request('/auth/register', {
    method: 'POST', body: { email: email.toUpperCase(), password }, status: 409,
  });
  await request('/auth/register', {
    method: 'POST', body: { email: secondEmail, password, role: 'ADMIN' }, status: 400,
  });
  await request('/auth/login', { method: 'POST', body: { email, password: password + 'x' }, status: 401 });
  const { payload: login } = await request('/auth/login', { method: 'POST', body: credentials });
  assert.equal(login.user.id, me.id);

  const { payload: other } = await request('/auth/register', {
    method: 'POST', body: { email: secondEmail, password }, status: 201,
  });
  assert.ok((await request('/products')).payload.length >= 6);
  assert.equal(me.role, 'CUSTOMER');
  await request('/admin/products', { status: 401 });
  await request('/admin/products', { token, status: 403 });
  const { payload: admin } = await request('/auth/login', { method: 'POST', body: {
    email: process.env.ADMIN_EMAIL ?? 'admin@shop.test',
    password: process.env.ADMIN_PASSWORD ?? '628417',
  } });
  const adminToken = admin.accessToken;
  assert.equal(admin.user.role, 'ADMIN');
  const { payload: product } = await request('/admin/products', {
    method: 'POST', token: adminToken, status: 201, body: {
      slug: 'verify-' + randomUUID(), name: '验收样品', description: '用于独立验证订单状态和库存。',
      category: '测试', priceCents: 1234, stock: 8, active: true,
    },
  });
  await request('/products/' + product.slug);

  const itemPath = '/cart/items/' + product.id;
  await request('/cart', { status: 401 });
  await request(itemPath, { method: 'PUT', token, body: { quantity: 0 }, status: 400 });
  await request(itemPath, { method: 'PUT', token, body: { quantity: '2' }, status: 400 });
  const { payload: cart } = await request(itemPath, { method: 'PUT', token, body: { quantity: 2 } });
  assert.equal(cart.totalCents, 2 * product.priceCents);
  assert.deepEqual((await request('/cart', { token: other.accessToken })).payload.items, []);
  await request(itemPath, { method: 'DELETE', token: other.accessToken });
  assert.equal((await request('/cart', { token })).payload.items[0].quantity, 2);
  const { payload: removed } = await request(itemPath, { method: 'DELETE', token });
  assert.equal(removed.items.length, 0);
  await request(itemPath, { method: 'PUT', token, body: { quantity: 1 } });

  const shipping = { recipient: '验收用户', phone: '13800138000', address: '北京市测试路 1 号' };
  const body = { ...shipping, requestId: randomUUID() };
  await request('/orders', { method: 'POST', token, body: { ...body, totalCents: 1 }, status: 400 });

  // 两个并发的同键请求对应同一订单，扣一次库存。
  const duplicates = await Promise.all([
    request('/orders', { method: 'POST', token, body, status: 201 }),
    request('/orders', { method: 'POST', token, body, status: 201 }),
  ]);
  const order = duplicates[0].payload;
  assert.equal(duplicates[1].payload.id, order.id);
  assert.equal(order.totalCents, product.priceCents);
  assert.equal(order.status, 'PENDING_PAYMENT');
  assert.equal((await request('/cart', { token })).payload.items.length, 0);
  assert.equal((await request('/products/' + product.slug)).payload.stock, product.stock - 1);
  await request('/orders', { method: 'POST', token, status: 409, body: { ...body, address: '新的收货地址 8 号' } });
  await request('/orders', { method: 'POST', token, status: 400, body: { ...body, requestId: randomUUID() } });

  const remaining = product.stock - 1;
  const quantity = Math.floor(remaining / 2) + 1;
  assert.ok(quantity <= 99);
  const competing = [token, other.accessToken];
  for (const bearer of competing) await request(itemPath, { method: 'PUT', token: bearer, body: { quantity } });
  const claims = await Promise.all(competing.map((bearer) =>
    request('/orders', {
      method: 'POST', token: bearer, status: [201, 409], body: { ...shipping, requestId: randomUUID() },
    }),
  ));
  assert.deepEqual(claims.map((claim) => claim.status).sort(), [201, 409]);
  assert.equal((await request('/products/' + product.slug)).payload.stock, remaining - quantity);
  const loser = competing[claims.findIndex((claim) => claim.status === 409)];
  assert.equal((await request('/cart', { token: loser })).payload.items[0].quantity, quantity);

  const orderPath = '/orders/' + order.id;
  await request(orderPath, { token: other.accessToken, status: 404 });
  const { payload: list } = await request('/orders', { token });
  assert.ok(list.some((entry) => entry.id === order.id));

  // 同时取消两次也只增加一次库存。已取消订单不进入支付状态。
  const cancelled = await Promise.all([
    request(orderPath + '/cancel', { method: 'POST', token }),
    request(orderPath + '/cancel', { method: 'POST', token }),
  ]);
  assert.ok(cancelled.every((result) => result.payload.status === 'CANCELLED'));
  assert.equal((await request('/products/' + product.slug)).payload.stock, remaining - quantity + 1);
  await request(orderPath + '/pay', { method: 'POST', token, status: 409 });

  const winnerIndex = claims.findIndex((claim) => claim.status === 201);
  const winner = competing[winnerIndex];
  const paidPath = '/orders/' + claims[winnerIndex].payload.id;
  const { payload: paid } = await request(paidPath + '/pay', { method: 'POST', token: winner });
  assert.equal(paid.status, 'PAID');
  assert.ok(paid.paidAt);
  assert.equal((await request(paidPath + '/pay', { method: 'POST', token: winner })).payload.paidAt, paid.paidAt);
  await request(paidPath + '/cancel', { method: 'POST', token: winner, status: 409 });

  const adminPath = '/admin/products/' + product.id;
  const beforeStock = (await request('/products/' + product.slug)).payload.stock;
  const { payload: updated } = await request(adminPath + '/stock', {
    method: 'PATCH', token: adminToken, body: { expectedStock: beforeStock, delta: 4 },
  });
  assert.equal(updated.stock, beforeStock + 4);
  await request(adminPath + '/stock', {
    method: 'PATCH', token: adminToken, body: { expectedStock: beforeStock, delta: 4 }, status: 409,
  });
  await request(adminPath + '/stock', {
    method: 'PATCH', token: adminToken, body: { expectedStock: updated.stock, delta: -updated.stock - 1 }, status: 409,
  });
  await request(adminPath, {
    method: 'PUT', token: adminToken, body: {
      name: '已下架验收样品', description: product.description, category: product.category,
      priceCents: product.priceCents + 100, active: false,
    },
  });
  await request('/products/' + product.slug, { status: 404 });
  const { payload: history } = await request(paidPath, { token: winner });
  assert.equal(history.items[0].priceCents, product.priceCents);
  assert.equal(history.items[0].productName, product.name);
}

const base = process.env.SHOP_API_URL ?? 'http://127.0.0.1:8080/api';
await verify(base);
console.log('统一响应、认证、购物车、订单并发、库存恢复与管理员权限验收通过。');
