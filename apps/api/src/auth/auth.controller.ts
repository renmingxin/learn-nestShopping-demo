/** 声明认证 HTTP 入口，控制器将校验后的 DTO 交给 Service。 */
import {
  Body,
  Controller,
  Get,
  Header,
  Headers,
  HttpCode,
  Post,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { AuthSession } from '@shop/contracts';
import type { IncomingHttpHeaders, ServerResponse } from 'node:http';
import { AuthGuard } from './auth.guard.js';
import { AuthService } from './auth.service.js';
import { LoginDto, RegisterDto } from './credentials.dto.js';
import { CurrentUserId } from './current-user-id.js';
import {
  requireBrowserSessionRequest,
  usesBrowserSession,
  writeSessionCookie,
} from './browser-session.js';

@Controller('auth')
export class AuthController {
  /** 从模块注入认证服务，使路由层专注 HTTP 语义。 */
  constructor(private readonly auth: AuthService) {}

  /** 创建账号，使用 POST 的默认 201 状态码。 */
  @Post('register')
  @Header('Cache-Control', 'no-store')
  register(
    @Body() input: RegisterDto,
    @Headers() headers: IncomingHttpHeaders,
    @Res({ passthrough: true }) response: ServerResponse,
  ) {
    return this.startSession(
      () => this.auth.register(input),
      headers,
      response,
    );
  }

  /** 验证邮箱和密码后建立会话，登录成功用 200 返回结果。 */
  @Post('login')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  login(
    @Body() input: LoginDto,
    @Headers() headers: IncomingHttpHeaders,
    @Res({ passthrough: true }) response: ServerResponse,
  ) {
    return this.startSession(() => this.auth.login(input), headers, response);
  }

  /** Cookie 可能已过期，退出仍应成功清除浏览器的会话。 */
  @Post('logout')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  logout(
    @Headers() headers: IncomingHttpHeaders,
    @Res({ passthrough: true }) response: ServerResponse,
  ) {
    requireBrowserSessionRequest(headers);
    writeSessionCookie(headers, response);
    return { signedOut: true };
  }

  /** 用最短的受保护路由展示 Guard 到参数装饰器的传递。 */
  @Get('me')
  @UseGuards(AuthGuard)
  me(@CurrentUserId() userId: string) {
    return this.auth.me(userId);
  }

  /** 浏览器从 Set-Cookie 接收凭证，命令行从 JSON 取出 JWT 做接口练习。 */
  private async startSession(
    issue: () => Promise<AuthSession>,
    headers: IncomingHttpHeaders,
    response: ServerResponse,
  ) {
    const browser = usesBrowserSession(headers);
    if (browser) requireBrowserSessionRequest(headers);
    const session = await issue();
    if (!browser) return session;
    writeSessionCookie(headers, response, session.accessToken);
    return session.user;
  }
}
