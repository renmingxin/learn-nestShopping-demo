/** 验证 Cookie 或 Bearer 里的 JWT，并把签名确认的身份交给下游 Controller。 */
import {
  Injectable,
  UnauthorizedException,
  type CanActivate,
  type ExecutionContext,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import type { Request, Response } from 'express';
import { getBrowserSessionCookie } from '../session/browser-session.js';
import { SessionService } from '../session/session.service.js';

const invalidSessionMessage = '登录已过期或凭证无效，请重新登录。';

export interface AuthRequest extends Request {
  auth?: { sub: string; sid: string };
}

@Injectable()
export class AuthGuard implements CanActivate {
  /** 复用认证模块中的签名配置，验证与签发使用对称的一组规则。 */
  constructor(
    private readonly jwt: JwtService,
    private readonly sessions: SessionService,
  ) {}

  /** Guard 在业务处理前拦截无效登录态。下游只使用签名验证后的 sub。 */
  async canActivate(context: ExecutionContext) {
    const http = context.switchToHttp();
    const request = http.getRequest<AuthRequest>();
    http.getResponse<Response>().set('Cache-Control', 'no-store');
    const cookie = getBrowserSessionCookie(request.headers);
    const token: unknown = cookie
      ? request.cookies[cookie.name]
      : /^Bearer ([^\s]+)$/i.exec(request.headers.authorization ?? '')?.[1];
    if (typeof token !== 'string' || !token) {
      throw new UnauthorizedException('请先登录。');
    }

    let payload: { sub?: unknown; sid?: unknown; type?: unknown };
    try {
      payload = await this.jwt.verifyAsync(token);
    } catch {
      throw new UnauthorizedException(invalidSessionMessage);
    }
    if (
      typeof payload.sub !== 'string' ||
      typeof payload.sid !== 'string' ||
      payload.type !== 'access'
    ) {
      throw new UnauthorizedException(invalidSessionMessage);
    }

    // 账号在另一个标签页切换后，旧页面的操作不能落到新账号上。
    const expectedUser = request.headers['x-shop-user'];
    if (cookie && expectedUser !== undefined && expectedUser !== payload.sub) {
      throw new UnauthorizedException(invalidSessionMessage);
    }
    await this.sessions.get(payload.sid, payload.sub);
    request.auth = { sub: payload.sub, sid: payload.sid };
    return true;
  }
}
