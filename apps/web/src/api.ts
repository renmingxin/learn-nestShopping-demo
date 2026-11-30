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

/** 统一检查 HTTP 状态与响应结构，页面只消费业务数据和可读错误。 */
export async function apiRequest<T>(
  path: string,
  { userId, ...init }: RequestInit & { userId?: string } = {},
): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.body) headers.set('Content-Type', 'application/json');
  headers.set('X-Shop-Session', 'cookie');
  // Cookie 由浏览器携带。用户 ID 只用于防止其他标签页切换账号后继续提交旧操作。
  if (userId) headers.set('X-Shop-User', userId);
  const response = await fetch('/api' + path, {
    ...init,
    headers,
    mode: 'same-origin',
    credentials: 'same-origin',
  });
  if (response.status === 204) return undefined as T;

  // 代理断线时可能返回纯文本。保留取消请求的异常，并对无效 JSON 提供回退。
  const body = (await response.json().catch((error: unknown) => {
    if (init.signal?.aborted) throw error;
    return null;
  })) as ApiResponse<T> | null;
  if (!response.ok) {
    if (
      body?.success === false &&
      body.statusCode === response.status &&
      typeof body.message === 'string'
    ) {
      const errors = Array.isArray(body.errors)
        ? body.errors.filter((item) => typeof item === 'string')
        : [];
      throw new ApiError(
        response.status,
        errors.length > 0 ? errors.join('；') : body.message,
      );
    }
    throw new ApiError(
      response.status,
      '请求失败（HTTP ' + response.status + '）。',
    );
  }
  if (
    body?.success !== true ||
    body.statusCode !== response.status ||
    !('data' in body)
  ) {
    throw new Error('服务器返回的响应格式不正确。');
  }
  return body.data;
}
