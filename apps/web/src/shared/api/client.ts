/**
 * 前端统一请求入口：添加 Cookie 模式标记、处理 401 续期、校验统一响应，再返回 data。
 * 页面和 Hook 不需要读取 JWT，也不用手动设置 Authorization，浏览器会携带 HttpOnly Cookie。
 * 首次请求 → 必要时等待一次共享续期 → 重试一次 → 解析结果，是本文件的主要阅读顺序。
 */
import type { ApiResponse } from '@shop/contracts';

/** HTTP 请求已完成但状态失败时使用，保留状态码，让页面区分 401 和服务器故障。 */
export class ApiError extends Error {
  /** message 交给 Error 保存，status 留给调用方判断；网络中断仍会抛原本的网络异常。 */
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

/**
 * 将 catch 收到的 unknown 转成页面可以展示的文字。
 * JavaScript 可以抛出任意值，因此只有确认是 Error 时才读取 message，否则使用默认文案。
 */
export function getErrorMessage(
  error: unknown,
  fallback = '请求失败，请重试。',
) {
  return error instanceof Error ? error.message : fallback;
}

/** 在 fetch 的标准选项上增加当前页面账号和 JSON 请求体，避免各页面重复序列化。 */
type ApiRequestOptions = RequestInit & {
  /** 页面当前账号，后端用它检查跨标签页切换账号的情况；它本身不证明身份。 */
  userId?: string;
  /** 本项目商城接口使用 JSON；传入对象后由 apiRequest 统一执行 JSON.stringify。 */
  json?: unknown;
};

// 模块变量会被当前页面内所有 apiRequest 调用共享。
// 多个请求一起遇到 401 时等待同一个 Promise，避免同时消费同一个 Refresh Token。
let pendingRefresh: Promise<void> | undefined;

/**
 * 为当前浏览器续期；本函数只调用原生 fetch，不调用 apiRequest，避免 401 处理递归。
 * pendingRefresh 解决同一页面内的竞争，Web Locks 进一步协调同源多个标签页。
 * 返回 Promise<void>：新凭证通过 Set-Cookie 保存，调用方不需要接收或保存 JWT。
 */
async function renewSession() {
  /**
   * 拿到续期执行机会后先探测登录状态：等待期间其他请求可能已经更新 Cookie。
   * 只有 /auth/me 明确返回 401 才尝试刷新；503 等服务故障不应该消费刷新令牌。
   */
  async function refreshIfNeeded() {
    const headers = { 'X-Shop-Session': 'cookie' };
    // JS 不能直接判断 HttpOnly Cookie 中的 JWT 是否过期，因此通过服务端确认。
    // 这里多一次 /me 是有意的；已经续好则直接返回，不再轮换 Refresh Token。
    const probe = await fetch('/api/auth/me', {
      headers,
      credentials: 'same-origin',
    });
    if (probe.ok) return;
    if (probe.status !== 401)
      throw new ApiError(probe.status, '暂时无法检查登录状态。');
    // 不发送令牌请求体：浏览器会携带 Refresh Cookie，服务端负责验证和轮换。
    const response = await fetch('/api/auth/refresh', {
      method: 'POST',
      headers,
      credentials: 'same-origin',
    });
    if (!response.ok)
      throw new ApiError(response.status, '登录续期失败，请重新登录。');
  }

  // Web Locks 按源协调标签页，在支持它的安全上下文中使用；回环地址可用于本机调试。
  // 锁回调完成后自动释放，其他标签页取得锁后仍要再次执行 /me 探测。
  if (navigator.locks) {
    await navigator.locks.request('shop-session-refresh', refreshIfNeeded);
  } else {
    // 缺少 Web Locks 时仍可合并同页请求，但无法阻止两个标签页同时轮换。
    // 若发生跨页竞争，后端按严格重放规则撤销该会话，需要重新登录。
    await refreshIfNeeded();
  }
}

/**
 * 发起商城 API 请求，并从 { success, statusCode, message, data } 中取出业务 data。
 * @param path 不带 /api 的路径，例如 /products，开发代理和容器代理共用该前缀。
 * @param options fetch 选项加 json/userId，signal 用于取消组件不再需要的请求。
 * @returns 成功响应的 data，T 是调用方期望的业务类型；运行时仍校验响应外层结构。
 * @throws HTTP 失败抛 ApiError；网络异常和取消异常按原样继续交给调用方。
 */
export async function apiRequest<T>(
  path: string,
  { userId, json, ...init }: ApiRequestOptions = {},
): Promise<T> {
  // Headers 会兼容 fetch 支持的多种头格式，避免直接合并对象时丢失原有配置。
  const headers = new Headers(init.headers);
  const body = json === undefined ? init.body : JSON.stringify(json);
  if (body) headers.set('Content-Type', 'application/json');
  // 此头告诉后端“本请求读取 Cookie”，并不携带 JWT，也不能代替认证。
  headers.set('X-Shop-Session', 'cookie');
  // Cookie 由浏览器携带。用户 ID 只用于防止其他标签页切换账号后继续提交旧操作。
  if (userId) headers.set('X-Shop-User', userId);
  const request: RequestInit = {
    ...init,
    body,
    headers,
    // Vite/Caddy 代理让网页和 /api 看起来属于同源，不需要页面跨域请求 API 容器。
    mode: 'same-origin',
    // 显式声明携带同源 Cookie，并允许浏览器接收该响应的 Set-Cookie。
    credentials: 'same-origin',
  };
  // fetch 遇到 HTTP 401/500 不会自动抛异常，必须检查 response.status/ok。
  let response = await fetch('/api' + path, request);
  // 登录密码错误不能触发续期；刷新与退出也不能再触发自身的认证流程。
  const canRefresh = path === '/auth/me' || !path.startsWith('/auth/');
  if (response.status === 401 && canRefresh) {
    // 第一位调用者创建 Promise，随后到来的同页请求直接等待它。
    if (!pendingRefresh) pendingRefresh = renewSession();
    try {
      await pendingRefresh;
    } finally {
      // 成功或失败都释放本页的共享引用，下一轮请求可以重新检查会话。
      pendingRefresh = undefined;
    }
    // 只重试一次。Guard 的 401 在业务执行前返回，表单请求可以安全重试。
    // 续期是多请求共享的，不绑定某一个组件的 signal；原请求取消后不再重发它。
    init.signal?.throwIfAborted();
    response = await fetch('/api' + path, request);
  }
  // 无内容的成功响应没有 JSON 可读，直接交付 undefined。
  if (response.status === 204) return undefined as T;

  // 代理断线时可能返回纯文本。保留取消请求的异常，并对无效 JSON 提供回退。
  let payload: ApiResponse<T> | null = null;
  try {
    payload = await response.json();
  } catch (error) {
    // 不把组件主动取消误报成“服务器响应格式错误”。
    if (init.signal?.aborted) throw error;
    if (response.ok) {
      throw new Error('服务器返回的响应格式不正确。', { cause: error });
    }
  }

  if (!response.ok) {
    // 先准备状态码回退；只有结构正确的统一错误响应才读取服务端文案。
    let message = '请求失败（HTTP ' + response.status + '）。';
    if (
      payload?.success === false &&
      payload.statusCode === response.status &&
      typeof payload.message === 'string'
    ) {
      // DTO 校验可能一次返回多条明细，保留字符串并合并，方便表单展示。
      const errors = Array.isArray(payload.errors)
        ? payload.errors.filter((item) => typeof item === 'string')
        : [];
      message = errors.length > 0 ? errors.join('；') : payload.message;
    }
    throw new ApiError(response.status, message);
  }

  // 泛型 T 不会验证网络数据，这里至少确认统一外层协议，防止把代理 HTML 等当业务对象。
  if (
    payload?.success !== true ||
    payload.statusCode !== response.status ||
    !('data' in payload)
  ) {
    throw new Error('服务器返回的响应格式不正确。');
  }
  return payload.data;
}
