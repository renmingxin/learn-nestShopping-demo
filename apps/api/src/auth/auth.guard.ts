/** 验证 Cookie 或 Bearer 里的 JWT，并把签名确认的身份交给下游 Controller。 */
import {
  Injectable,
  UnauthorizedException,
  type CanActivate,
  type ExecutionContext,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import type { IncomingHttpHeaders, ServerResponse } from 'node:http';
import { readSessionCookie, usesBrowserSession } from './browser-session.js';

export interface AuthRequest {
  headers: IncomingHttpHeaders;
  auth?: { sub: string };
}

@Injectable()
export class AuthGuard implements CanActivate {
  /** 复用认证模块中的签名配置，验证与签发使用对称的一组规则。 */
  constructor(private readonly jwt: JwtService) {}

  /** Guard 在业务处理前拦截无效登录态。下游只使用签名验证后的 sub。 */
  async canActivate(context: ExecutionContext) {
    const http = context.switchToHttp();
    const request = http.getRequest<AuthRequest>();
    http.getResponse<ServerResponse>().setHeader('Cache-Control', 'no-store');
    const browser = usesBrowserSession(request.headers);
    const token = browser
      ? readSessionCookie(request.headers)
      : /^Bearer ([^\s]+)$/i.exec(request.headers.authorization ?? '')?.[1];
    if (!token) throw new UnauthorizedException('请先登录。');

    try {
      const payload = await this.jwt.verifyAsync<{ sub?: unknown }>(token);
      if (typeof payload.sub !== 'string')
        throw new Error('Missing token subject');
      // 账号在另一个标签页切换后，旧页面的操作不能落到新账号上。
      const expectedUser = request.headers['x-shop-user'];
      if (
        browser &&
        expectedUser !== undefined &&
        expectedUser !== payload.sub
      ) {
        throw new Error('Session account changed');
      }
      request.auth = { sub: payload.sub };
      return true;
    } catch {
      throw new UnauthorizedException('登录已过期或凭证无效，请重新登录。');
    }
  }
}
