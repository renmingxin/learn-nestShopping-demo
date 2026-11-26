/** 封装 HTTP 请求和错误反馈，组件只处理自己的业务状态。 */
interface ErrorBody {
  message?: string | string[];
}

/** fetch 只有网络故障才 reject，HTTP 状态需显式检查。 */
export async function apiRequest<T>(
  path: string,
  { accessToken, ...init }: RequestInit & { accessToken?: string } = {},
): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.body) headers.set('Content-Type', 'application/json');
  // 调用受保护的接口时才添加令牌，公开目录仍然可匿名访问。
  if (accessToken) headers.set('Authorization', 'Bearer ' + accessToken);
  const response = await fetch('/api' + path, { ...init, headers });
  if (!response.ok) {
    const body = (await response.json().catch(() => ({}))) as ErrorBody;
    const message = Array.isArray(body.message) ? body.message.join('；') : body.message;
    throw new Error(message ?? '请求失败（HTTP ' + response.status + '）。');
  }
  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}
