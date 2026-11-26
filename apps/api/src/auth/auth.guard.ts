/** 验证 Bearer JWT 并把已认证的身份交给下游 Controller。 */
import { Injectable, UnauthorizedException, type CanActivate, type ExecutionContext } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';

export interface AuthRequest {
  headers: { authorization?: string };
  auth?: { sub: string };
}

@Injectable()
export class AuthGuard implements CanActivate {
  /** 复用认证模块中的签名配置，验证与签发使用对称的一组规则。 */
  constructor(private readonly jwt: JwtService) {}

  /** Guard 在业务处理前拦截无效登录态。下游只使用签名验证后的 sub。 */
  async canActivate(context: ExecutionContext) {
    const request = context.switchToHttp().getRequest<AuthRequest>();
    const match = /^Bearer ([^\s]+)$/i.exec(request.headers.authorization ?? '');
    if (!match) throw new UnauthorizedException('请先登录。');

    try {
      const payload = await this.jwt.verifyAsync<{ sub?: unknown }>(match[1]);
      if (typeof payload.sub !== 'string') throw new Error('Missing token subject');
      request.auth = { sub: payload.sub };
      return true;
    } catch {
      throw new UnauthorizedException('登录已过期或凭证无效，请重新登录。');
    }
  }
}
