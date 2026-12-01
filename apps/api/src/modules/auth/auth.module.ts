/** 认证模块配置签名和验证，并公开可被其他业务模块复用的 Guard。 */
import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { DatabaseModule } from '../../database/database.module.js';
import { AuthController } from './auth.controller.js';
import { AuthService } from './auth.service.js';
import { AdminGuard } from './guards/admin.guard.js';
import { AuthGuard } from './guards/auth.guard.js';
import { accessTokenTtlSeconds } from './session/browser-session.js';
import { SessionService } from './session/session.service.js';

@Module({
  imports: [
    DatabaseModule,
    JwtModule.registerAsync({
      /** 在启动入口加载环境变量后再读取密钥。 */
      useFactory() {
        const secret = process.env.JWT_SECRET;
        if (!secret || secret.length < 32)
          throw new Error('请配置至少 32 字符的 JWT_SECRET。');
        const issuer = 'nest-shopping-api';
        const audience = 'nest-shopping-web';
        return {
          secret,
          signOptions: {
            algorithm: 'HS256',
            expiresIn: accessTokenTtlSeconds,
            issuer,
            audience,
          },
          verifyOptions: { algorithms: ['HS256'], issuer, audience },
        };
      },
    }),
  ],
  controllers: [AuthController],
  providers: [AuthService, AuthGuard, AdminGuard, SessionService],
  exports: [AuthGuard, AdminGuard, JwtModule, SessionService],
})
export class AuthModule {}
