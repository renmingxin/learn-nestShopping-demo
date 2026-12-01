/** 浏览器会话共用的 Cookie 配置与请求校验。 */
import { ForbiddenException } from '@nestjs/common';
import type { CookieOptions } from 'express';
import type { IncomingHttpHeaders } from 'node:http';

export const accessTokenTtlSeconds = 15 * 60;
export const refreshTokenTtlSeconds = 7 * 24 * 60 * 60;

/** 写入、读取和清除 Cookie 时使用相同的名称和属性。 */
export interface BrowserSessionCookie {
  name: string;
  refreshName: string;
  options: CookieOptions;
}

/** 网页请求通过来源校验后使用 Cookie，终端请求按 Bearer 处理。 */
export function getBrowserSessionCookie(
  headers: IncomingHttpHeaders,
): BrowserSessionCookie | undefined {
  if (headers['x-shop-session'] !== 'cookie') return;

  const host = headers.host ?? '';
  // 本机两个 HTTP 入口按端口分开；公开站点使用 HTTPS 的 Host Cookie。
  const local = /^(?:localhost|127\.0\.0\.1|\[::1\])(?::(\d+))?$/i.exec(host);
  const secure = !local;
  const expectedOrigin = (secure ? 'https://' : 'http://') + host;
  const site = headers['sec-fetch-site'];
  if (
    (site !== undefined && site !== 'same-origin') ||
    (headers.origin !== undefined && headers.origin !== expectedOrigin)
  ) {
    throw new ForbiddenException('会话操作需要从商城页面发起。');
  }
  return {
    name: local ? 'shop_session_' + (local[1] ?? '80') : '__Host-shop_session',
    refreshName: local
      ? 'shop_refresh_' + (local[1] ?? '80')
      : '__Host-shop_refresh',
    options: {
      httpOnly: true,
      secure,
      sameSite: 'lax',
      path: '/',
    },
  };
}
