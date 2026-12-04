/**
 * Cookie 模式的配置与来源检查，供 Controller 和 AuthGuard 共用。
 * 这里只确定“从哪里读凭证、用什么 Cookie 名称和属性”，不负责验 JWT 或查询 Redis。
 * 实际写入/清除仍在 Controller 中直接调用 res.cookie / res.clearCookie。
 */
import { ForbiddenException } from '@nestjs/common';
import type { CookieOptions } from 'express';
import type { IncomingHttpHeaders } from 'node:http';

/** 访问令牌最长 15 分钟，JWT 签名选项的时间单位是秒。 */
export const accessTokenTtlSeconds = 15 * 60;
/** 登录会话最长七天；刷新沿用原截止时间，而不是每刷新一次再延长七天。 */
export const refreshTokenTtlSeconds = 7 * 24 * 60 * 60;

/** 写入、读取和清除 Cookie 时使用相同的名称和属性。 */
export interface BrowserSessionCookie {
  /** Access Token 的 Cookie 名称，业务 Guard 按它读取凭证。 */
  name: string;
  /** Refresh Token 的 Cookie 名称，仅刷新和退出流程需要读取。 */
  refreshName: string;
  /** 写入和清除时共用属性，具体的 maxAge 在签发后按剩余有效期设置。 */
  options: CookieOptions;
}

/**
 * 根据 X-Shop-Session 选择凭证来源，通过来源检查后返回 Cookie 配置。
 * 此请求头只是模式标记，不是密码或授权证明；最终身份仍由 JWT 和 Redis 确认。
 * @returns Cookie 模式的名称和属性；不带模式标记时返回 undefined，由调用方走终端流程。
 * @throws Cookie 模式下发现不一致的 Origin 或非同源 Sec-Fetch-Site 时返回 403。
 */
export function getBrowserSessionCookie(
  headers: IncomingHttpHeaders,
): BrowserSessionCookie | undefined {
  // 前端请求封装统一设置此标记；终端可不设置，并手动提交 Bearer 或刷新请求体。
  if (headers['x-shop-session'] !== 'cookie') return;

  const host = headers.host ?? '';
  // 本机两个 HTTP 入口用不同名称，避免 5173 开发页和 8080 容器页互相覆盖登录态。
  // Cookie 本身不按端口隔离；名称后缀只是本项目的命名约定，不是浏览器的安全边界。
  const local = /^(?:localhost|127\.0\.0\.1|\[::1\])(?::(\d+))?$/i.exec(host);
  // 当前部署约定：回环地址支持 HTTP 调试，公开域名只通过 HTTPS 提供 Cookie 会话。
  const secure = !local;
  const expectedOrigin = (secure ? 'https://' : 'http://') + host;
  const site = headers['sec-fetch-site'];
  // 同站点仍可能跨端口或跨子域，所以 Cookie 操作进一步要求 same-origin。
  // 部分终端请求没有这些头，因此仅在头存在时比较；不能把此检查当成 JWT 验证。
  if (
    (site !== undefined && site !== 'same-origin') ||
    (headers.origin !== undefined && headers.origin !== expectedOrigin)
  ) {
    throw new ForbiddenException('会话操作需要从商城页面发起。');
  }
  return {
    // __Host- 前缀要求 Secure、Path=/ 且不设置 Domain，限制公开站点 Cookie 的作用域。
    name: local ? 'shop_session_' + (local[1] ?? '80') : '__Host-shop_session',
    refreshName: local
      ? 'shop_refresh_' + (local[1] ?? '80')
      : '__Host-shop_refresh',
    options: {
      // JS 无法直接读取 Cookie，减少 XSS 直接窃取令牌的途径；它并不能消除 XSS 本身。
      httpOnly: true,
      // 仅在 HTTPS 下传输，避免明文泄露。
      secure,
      // Lax 缓解跨站请求携带 Cookie 的风险，配合来源检查和自定义模式头使用。
      sameSite: 'lax',
      // 两个 Cookie 都用于 /api 下的不同认证操作，统一根路径便于写入和清除。
      path: '/',
    },
  };
}
