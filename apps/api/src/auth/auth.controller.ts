/** 声明认证 HTTP 入口，控制器将校验后的 DTO 交给 Service。 */
import { Body, Controller, Get, HttpCode, Post, UseGuards } from '@nestjs/common';
import { AuthGuard } from './auth.guard.js';
import { AuthService } from './auth.service.js';
import { CredentialsDto } from './credentials.dto.js';
import { CurrentUserId } from './current-user-id.js';

@Controller('auth')
export class AuthController {
  /** 从模块注入认证服务，使路由层专注 HTTP 语义。 */
  constructor(private readonly auth: AuthService) {}

  /** 创建账号，使用 POST 的默认 201 状态码。 */
  @Post('register')
  register(@Body() input: CredentialsDto) {
    return this.auth.register(input);
  }

  /** 验证凭证返回新的访问令牌，成功状态设为 200。 */
  @Post('login')
  @HttpCode(200)
  login(@Body() input: CredentialsDto) {
    return this.auth.login(input);
  }

  /** 用最短的受保护路由展示 Guard 到参数装饰器的传递。 */
  @Get('me')
  @UseGuards(AuthGuard)
  me(@CurrentUserId() userId: string) {
    return this.auth.me(userId);
  }
}
