/** 封装 HTTP 请求和错误反馈，组件只处理自己的业务状态。 */
import type { ApiResponse } from '@shop/contracts';

/** 统一检查 HTTP 状态与响应结构，页面只消费业务数据和可读错误。 */
export async function apiRequest<T>(
  path: string,
  { accessToken, ...init }: RequestInit & { accessToken?: string } = {},
): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.body) headers.set('Content-Type', 'application/json');
  // 调用受保护的接口时才添加令牌，公开目录仍然可匿名访问。
  if (accessToken) headers.set('Authorization', 'Bearer ' + accessToken);
  const response = await fetch('/api' + path, { ...init, headers });
  if (response.status === 204) return undefined as T;

  // 代理断线时可能返回纯文本。保留取消请求的异常，并对无效 JSON 提供回退。
  const body = (await response.json().catch((error: unknown) => {
    if (init.signal?.aborted) throw error;
    return null;
  })) as ApiResponse<T> | null;
  if (!response.ok) {
    if (body?.success === false && body.statusCode === response.status && typeof body.message === 'string') {
      const errors = Array.isArray(body.errors) ? body.errors.filter((item) => typeof item === 'string') : [];
      throw new Error(errors.length > 0 ? errors.join('；') : body.message);
    }
    throw new Error('请求失败（HTTP ' + response.status + '）。');
  }
  if (body?.success !== true || body.statusCode !== response.status || !('data' in body)) {
    throw new Error('服务器返回的响应格式不正确。');
  }
  return body.data;
}
