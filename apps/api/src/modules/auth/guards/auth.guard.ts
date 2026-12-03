/**
 * 业务接口的认证入口，执行顺序为：读取凭证 → 验签 → 查 Redis 会话 → 写入身份。
 * Guard 在 Controller 之前执行，认证失败时购物车、下单等业务方法尚未开始。
 * 此文件回答“请求是谁发起的”；是否有管理员权限由 AdminGuard 继续判断。
 */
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

/** 给 Express 请求补充内部身份字段，供后续 Guard、参数装饰器和控制器读取。 */
export interface AuthRequest extends Request {
  /** 可选是因为请求进入 AuthGuard 前尚未建立身份；此值不从请求体或用户 ID 头直接取得。 */
  auth?: { sub: string; sid: string };
}

/** 只有路由显式使用 @UseGuards(AuthGuard) 才会执行这段认证流程。 */
@Injectable()
export class AuthGuard implements CanActivate {
  /** 复用认证模块中的签名配置，验证与签发使用对称的一组规则。 */
  constructor(
    private readonly jwt: JwtService,
    private readonly sessions: SessionService,
  ) {}

  /**
   * 返回 true 才允许进入路由；抛出的 401/403/503 由全局异常过滤器统一输出。
   * JWT 在有效期内只是第一关，必须确认 Redis 中的 sid 仍有效，才能立即撤销登录。
   */
  async canActivate(context: ExecutionContext) {
    const http = context.switchToHttp();
    const request = http.getRequest<AuthRequest>();
    // 身份相关响应不应被浏览器或代理缓存，认证失败的响应也沿用这个头。
    http.getResponse<Response>().set('Cache-Control', 'no-store');
    const cookie = getBrowserSessionCookie(request.headers);
    // 来源由模式明确选择，不在 Cookie 失败时悄悄退回另一份 Bearer 凭证。
    const token: unknown = cookie
      ? request.cookies[cookie.name]
      : /^Bearer ([^\s]+)$/i.exec(request.headers.authorization ?? '')?.[1];
    if (typeof token !== 'string' || !token) {
      throw new UnauthorizedException('请先登录。');
    }

    // unknown 强迫后面检查实际字段类型；TypeScript 泛型不能代替运行时输入校验。
    let payload: { sub?: unknown; sid?: unknown; type?: unknown };
    try {
      // verifyAsync 会检查签名、exp 和模块配置的算法/issuer/audience；decode 不能替代它。
      payload = await this.jwt.verifyAsync(token);
    } catch {
      throw new UnauthorizedException(invalidSessionMessage);
    }
    // Refresh Token 虽然也有合法签名，但用途不同，不能拿来访问订单等业务接口。
    if (
      typeof payload.sub !== 'string' ||
      typeof payload.sid !== 'string' ||
      payload.type !== 'access'
    ) {
      throw new UnauthorizedException(invalidSessionMessage);
    }

    // X-Shop-User 只是页面认为自己正在操作的账号，不是身份来源。
    // 账号在另一个标签页切换后，Cookie 已变化，旧页面的操作不能落到新账号上。
    const expectedUser = request.headers['x-shop-user'];
    if (cookie && expectedUser !== undefined && expectedUser !== payload.sub) {
      throw new UnauthorizedException(invalidSessionMessage);
    }
    // 不缓存检查结果：退出删除 Redis 记录后，下次请求立即无法通过这一关。
    await this.sessions.get(payload.sid, payload.sub);
    // 到这里才给请求挂载可信身份，下游 CurrentUserId 只取这里的 sub。
    request.auth = { sub: payload.sub, sid: payload.sid };
    return true;
  }
}
