/**
 * 认证 HTTP 入口：接收 DTO、选择凭证来源、设置 Cookie，并把业务交给 AuthService。
 * 前缀 /api 在 main.ts 配置，因此 @Controller('auth') 对应 /api/auth。
 * 浏览器模式返回用户资料并写 HttpOnly Cookie；终端模式返回令牌，便于学习 Bearer 请求。
 */
import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  Header,
  Headers,
  HttpCode,
  Post,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { AuthSession } from '@shop/contracts';
import type { Request, Response } from 'express';
import type { IncomingHttpHeaders } from 'node:http';
import { AuthGuard } from './guards/auth.guard.js';
import { AuthService } from './auth.service.js';
import { LoginDto, RegisterDto } from './dto/credentials.dto.js';
import { RefreshTokenDto } from './dto/refresh-token.dto.js';
import { CurrentUserId } from './decorators/current-user-id.decorator.js';
import {
  getBrowserSessionCookie,
  type BrowserSessionCookie,
} from './session/browser-session.js';

/** 控制器不查询数据库，也不直接操作 Redis，保持 HTTP 层和业务层职责清楚。 */
@Controller('auth')
export class AuthController {
  /** 从模块注入认证服务，使路由层专注 HTTP 语义。 */
  constructor(private readonly auth: AuthService) {}

  /**
   * POST /api/auth/register：ValidationPipe 先校验 DTO，再注册并自动登录。
   * 成功保留 Nest 对 POST 默认使用的 201；no-store 避免缓存包含身份或令牌的响应。
   */
  @Post('register')
  @Header('Cache-Control', 'no-store')
  async register(
    @Body() input: RegisterDto,
    @Headers() headers: IncomingHttpHeaders,
    // passthrough 允许设置 Cookie，同时把返回值交回 Nest 的统一成功拦截器。
    @Res({ passthrough: true }) res: Response,
  ) {
    // 先检查请求来源，再产生创建账号/会话的副作用，来源不合法时直接拒绝。
    const cookie = getBrowserSessionCookie(headers);
    const session = await this.auth.register(input);
    return this.sendSession(res, session, cookie);
  }

  /**
   * POST /api/auth/login：验证密码后创建会话，成功显式返回 200。
   * Cookie 名称和来源规则与注册共用配置，两条入口最后都走 sendSession。
   */
  @Post('login')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  async login(
    @Body() input: LoginDto,
    @Headers() headers: IncomingHttpHeaders,
    @Res({ passthrough: true }) res: Response,
  ) {
    const cookie = getBrowserSessionCookie(headers);
    const session = await this.auth.login(input);
    return this.sendSession(res, session, cookie);
  }

  /**
   * POST /api/auth/refresh：Access Token 过期后，用 Refresh Token 换取下一组令牌。
   * 此路由不能使用 AuthGuard，因为 Access Token 失效正是需要调用它的原因。
   * AuthService 会单独验证 Refresh Token，再通过 Redis 检查和轮换会话。
   */
  @Post('refresh')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  async refresh(
    @Req() req: Request,
    @Body() input: RefreshTokenDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    const cookie = getBrowserSessionCookie(req.headers);
    // cookie-parser 已在 main.ts 挂载。浏览器只读 Cookie，终端只读请求体，避免混用。
    // unknown 表示它仍是外部输入；typeof 检查后才能把字符串传给签名验证方法。
    const token: unknown = cookie
      ? req.cookies[cookie.refreshName]
      : input?.refreshToken;
    const session = await this.auth.refresh(
      typeof token === 'string' ? token : undefined,
    );
    // 两种 Cookie 都需要更新：Access Token 续期，Refresh Token 替换为本轮的新值。
    return this.sendSession(res, session, cookie);
  }

  /**
   * POST /api/auth/logout：先撤销服务端会话，再清除浏览器的两种 Cookie。
   * 不挂 AuthGuard，让 Access Token 已过期的用户也能主动退出。
   * 删除 Redis 会话后，旧 JWT 即使尚未过期，也不能通过下一次受保护请求的检查。
   */
  @Post('logout')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  async logout(
    @Req() req: Request,
    @Headers() headers: IncomingHttpHeaders,
    @Res({ passthrough: true }) res: Response,
  ) {
    const cookie = getBrowserSessionCookie(headers);
    if (cookie) {
      // Access Cookie 可能已到期消失，先尝试仍存活的 Refresh Cookie。
      // 再尝试 Access Cookie，兼容刷新 Cookie 缺失的情况；同一个 sid 重复 DEL 是安全的。
      const refreshToken: unknown = req.cookies[cookie.refreshName];
      const accessToken: unknown = req.cookies[cookie.name];
      await this.auth.logout(
        typeof refreshToken === 'string' ? refreshToken : undefined,
        'refresh',
      );
      await this.auth.logout(
        typeof accessToken === 'string' ? accessToken : undefined,
        'access',
      );
      // 同名、同 path、同域配置才能定位原 Cookie；清除时不带新的 maxAge。
      // 只有撤销成功才清除，Redis 故障时保留 Cookie，页面可再次尝试退出。
      res.clearCookie(cookie.name, cookie.options);
      res.clearCookie(cookie.refreshName, cookie.options);
    } else {
      // 终端没有 Cookie，按 Authorization: Bearer <accessToken> 提取签名凭证。
      const token = /^Bearer ([^\s]+)$/i.exec(headers.authorization ?? '')?.[1];
      if (!token) throw new ForbiddenException('请提供登录凭证。');
      await this.auth.logout(token, 'access');
    }
    // 统一成功拦截器会输出 { success: true, statusCode: 200, ..., data: { signedOut: true } }。
    return { signedOut: true };
  }

  /**
   * GET /api/auth/me：页面刷新后用它恢复公开用户资料。
   * AuthGuard 先验 JWT 和 Redis，会话有效后 CurrentUserId 从 request.auth 读取身份。
   * 前端只恢复用户资料；HttpOnly Cookie 仍由浏览器保存，不需要 JS 读取令牌。
   */
  @Get('me')
  @UseGuards(AuthGuard)
  me(@CurrentUserId() userId: string) {
    return this.auth.me(userId);
  }

  /**
   * 为注册、登录和刷新统一交付认证结果。
   * @param cookie 有值表示来源检查通过的 Cookie 模式；无值表示终端令牌模式。
   * @returns 浏览器只得到 PublicUser；终端得到 AuthSession，以便手动设置 Bearer 请求头。
   */
  private sendSession(
    res: Response,
    session: AuthSession,
    cookie?: BrowserSessionCookie,
  ) {
    if (!cookie) return session;
    // res.cookie 生成 Set-Cookie 响应头，浏览器接收后自行保存，不需要前端手动写 Cookie。
    // JWT 有效期用秒，Express 的 maxAge 用毫秒；属性配置来自 browser-session.ts。
    res.cookie(cookie.name, session.accessToken, {
      ...cookie.options,
      maxAge: session.expiresIn * 1000,
    });
    // Refresh Cookie 的寿命是会话剩余时间，续期不会重新获得完整七天。
    res.cookie(cookie.refreshName, session.refreshToken, {
      ...cookie.options,
      maxAge: session.refreshExpiresIn * 1000,
    });
    // 不把 JWT 放进网页 JSON，减少页面脚本能够直接接触凭证的途径。
    return session.user;
  }
}
