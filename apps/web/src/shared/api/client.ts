/** 封装 HTTP 请求和错误反馈，组件只处理自己的业务状态。 */
import type { ApiResponse } from '@shop/contracts';

/** 保留 HTTP 状态，让会话恢复区分未登录和服务暂时不可用。 */
export class ApiError extends Error {
  /** 统一保存服务端状态码和适合在页面展示的消息。 */
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

/** 取出可显示的错误文字，也兼容网络或第三方代码抛出的其他值。 */
export function getErrorMessage(
  error: unknown,
  fallback = '请求失败，请重试。',
) {
  return error instanceof Error ? error.message : fallback;
}

type ApiRequestOptions = RequestInit & { userId?: string; json?: unknown };

// 同一页面的并发 401 共用一次刷新，避免多次使用同一个 Refresh Token。
let pendingRefresh: Promise<void> | undefined;

/** Web Locks 让同源的多个标签页按顺序续期，后来的标签页先检查是否已续好。 */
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

/** 统一检查 HTTP 状态与响应结构，页面只消费业务数据和可读错误。 */
export async function apiRequest<T>(
  path: string,
  { userId, json, ...init }: ApiRequestOptions = {},
): Promise<T> {
  const headers = new Headers(init.headers);
  const body = json === undefined ? init.body : JSON.stringify(json);
  if (body) headers.set('Content-Type', 'application/json');
  headers.set('X-Shop-Session', 'cookie');
  // Cookie 由浏览器携带。用户 ID 只用于防止其他标签页切换账号后继续提交旧操作。
  if (userId) headers.set('X-Shop-User', userId);
  const request: RequestInit = {
    ...init,
    body,
    headers,
    mode: 'same-origin',
    credentials: 'same-origin',
  };
  let response = await fetch('/api' + path, request);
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
  if (response.status === 204) return undefined as T;

  // 代理断线时可能返回纯文本。保留取消请求的异常，并对无效 JSON 提供回退。
  let payload: ApiResponse<T> | null = null;
  try {
    payload = await response.json();
  } catch (error) {
    if (init.signal?.aborted) throw error;
    if (response.ok) {
      throw new Error('服务器返回的响应格式不正确。', { cause: error });
    }
  }

  if (!response.ok) {
    let message = '请求失败（HTTP ' + response.status + '）。';
    if (
      payload?.success === false &&
      payload.statusCode === response.status &&
      typeof payload.message === 'string'
    ) {
      const errors = Array.isArray(payload.errors)
        ? payload.errors.filter((item) => typeof item === 'string')
        : [];
      message = errors.length > 0 ? errors.join('；') : payload.message;
    }
    throw new ApiError(response.status, message);
  }

  if (
    payload?.success !== true ||
    payload.statusCode !== response.status ||
    !('data' in payload)
  ) {
    throw new Error('服务器返回的响应格式不正确。');
  }
  return payload.data;
}
