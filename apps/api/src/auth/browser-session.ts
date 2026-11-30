/** Cookie 会话的 HTTP 规则集中在这里，JWT 的签发和验证仍由认证模块统一处理。 */
import { ForbiddenException } from '@nestjs/common';
import type { IncomingHttpHeaders, ServerResponse } from 'node:http';

export const accessTokenTtlSeconds = 60 * 60;

/** 识别前端主动选择的 Cookie 认证，命令行客户端仍可走 Bearer 流程。 */
export function usesBrowserSession(headers: IncomingHttpHeaders) {
  return headers['x-shop-session'] === 'cookie';
}

/** 公开域名用仅限 HTTPS 的 Host Cookie。本地 HTTP 按端口区分 Vite 和 Docker。 */
function cookieSettings(host: string) {
  const local = /^(?:localhost|127\.0\.0\.1|\[::1\])(?::(\d+))?$/i.exec(host);
  return local
    ? { name: 'shop_session_' + (local[1] ?? '80'), secure: false }
    : { name: '__Host-shop_session', secure: true };
}

/** 用浏览器自动提供的来源信息和自定义头限制会话请求，防止跨源触发。 */
export function requireBrowserSessionRequest(headers: IncomingHttpHeaders) {
  const host = headers.host ?? '';
  const { secure } = cookieSettings(host);
  const expectedOrigin = (secure ? 'https://' : 'http://') + host;
  const site = headers['sec-fetch-site'];
  if (
    !usesBrowserSession(headers) ||
    (site !== undefined && site !== 'same-origin') ||
    (headers.origin !== undefined && headers.origin !== expectedOrigin)
  ) {
    throw new ForbiddenException('会话操作需要从商城页面发起。');
  }
}

/** 只取当前站点的会话 Cookie，签名和有效期由 AuthGuard 验证。 */
export function readSessionCookie(headers: IncomingHttpHeaders) {
  requireBrowserSessionRequest(headers);
  const { name } = cookieSettings(headers.host ?? '');
  const prefix = name + '=';
  return headers.cookie
    ?.split(';')
    .map((part) => part.trim())
    .find((part) => part.startsWith(prefix))
    ?.slice(prefix.length);
}

/** 登录设置一小时 Cookie，退出用相同名称和路径让浏览器立即移除。 */
export function writeSessionCookie(
  headers: IncomingHttpHeaders,
  response: ServerResponse,
  token?: string,
) {
  const { name, secure } = cookieSettings(headers.host ?? '');
  const attributes = [
    name + '=' + (token ?? ''),
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    'Max-Age=' + (token === undefined ? 0 : accessTokenTtlSeconds),
  ];
  if (secure) attributes.push('Secure');
  response.setHeader('Set-Cookie', attributes.join('; '));
}
