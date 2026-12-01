/** 声明认证 HTTP 入口，控制器将校验后的 DTO 交给 Service。 */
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

@Controller('auth')
export class AuthController {
  /** 从模块注入认证服务，使路由层专注 HTTP 语义。 */
  constructor(private readonly auth: AuthService) {}

  /** 创建账号，使用 POST 的默认 201 状态码。 */
  @Post('register')
  @Header('Cache-Control', 'no-store')
  async register(
    @Body() input: RegisterDto,
    @Headers() headers: IncomingHttpHeaders,
    @Res({ passthrough: true }) res: Response,
  ) {
    const cookie = getBrowserSessionCookie(headers);
    const session = await this.auth.register(input);
    return this.sendSession(res, session, cookie);
  }

  /** 验证邮箱和密码后建立会话，登录成功用 200 返回结果。 */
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

  /** Refresh Token 从 Cookie 或请求体读取，轮换后重新写入两种 Cookie。 */
  @Post('refresh')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  async refresh(
    @Req() req: Request,
    @Body() input: RefreshTokenDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    const cookie = getBrowserSessionCookie(req.headers);
    const token: unknown = cookie
      ? req.cookies[cookie.refreshName]
      : input?.refreshToken;
    const session = await this.auth.refresh(
      typeof token === 'string' ? token : undefined,
    );
    return this.sendSession(res, session, cookie);
  }

  /** 删除 Redis 会话后清除 Cookie，旧 Access Token 随即无法通过 Guard。 */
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
      res.clearCookie(cookie.name, cookie.options);
      res.clearCookie(cookie.refreshName, cookie.options);
    } else {
      const token = /^Bearer ([^\s]+)$/i.exec(headers.authorization ?? '')?.[1];
      if (!token) throw new ForbiddenException('请提供登录凭证。');
      await this.auth.logout(token, 'access');
    }
    return { signedOut: true };
  }

  /** 用最短的受保护路由展示 Guard 到参数装饰器的传递。 */
  @Get('me')
  @UseGuards(AuthGuard)
  me(@CurrentUserId() userId: string) {
    return this.auth.me(userId);
  }

  /** 浏览器从 Set-Cookie 接收凭证，命令行从 JSON 取出 JWT 做接口练习。 */
  private sendSession(
    res: Response,
    session: AuthSession,
    cookie?: BrowserSessionCookie,
  ) {
    if (!cookie) return session;
    // JWT 有效期用秒，Express 的 maxAge 用毫秒。
    res.cookie(cookie.name, session.accessToken, {
      ...cookie.options,
      maxAge: session.expiresIn * 1000,
    });
    res.cookie(cookie.refreshName, session.refreshToken, {
      ...cookie.options,
      maxAge: session.refreshExpiresIn * 1000,
    });
    return session.user;
  }
}
