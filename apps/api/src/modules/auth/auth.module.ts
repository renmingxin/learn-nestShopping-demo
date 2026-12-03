/**
 * 认证模块的组装入口：声明 HTTP 控制器、业务服务、Guard、Redis 会话服务和 JWT 配置。
 * Nest 根据 imports/providers/exports 建立依赖关系，业务文件只需在构造函数中声明依赖。
 */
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
    // AuthService 查询用户，AdminGuard 查询角色，数据库连接统一从 DatabaseModule 获取。
    DatabaseModule,
    JwtModule.registerAsync({
      /**
       * 在 Nest 创建依赖时读取环境变量，而不是在文件 import 时读取。
       * main.ts 会先加载 .env，再创建 Nest 应用，避免密钥在配置加载前就被取成 undefined。
       */
      useFactory() {
        const secret = process.env.JWT_SECRET;
        if (!secret || secret.length < 32)
          throw new Error('请配置至少 32 字符的 JWT_SECRET。');
        // issuer 表示由谁签发，audience 表示签给谁；验证时两项都必须匹配。
        const issuer = 'nest-shopping-api';
        const audience = 'nest-shopping-web';
        return {
          // HS256 使用同一密钥签名与验签；密钥只保留在服务端，不传给浏览器。
          secret,
          signOptions: {
            algorithm: 'HS256',
            // 默认按 Access Token 设置，刷新令牌在 signTokens 中显式覆盖有效期。
            expiresIn: accessTokenTtlSeconds,
            issuer,
            audience,
          },
          // 固定算法白名单，不根据未经验证的 JWT header 随意选择验签算法。
          verifyOptions: { algorithms: ['HS256'], issuer, audience },
        };
      },
    }),
  ],
  // 控制器承接路由；providers 中的类由 Nest 创建并注入需要它们的构造函数。
  controllers: [AuthController],
  providers: [AuthService, AuthGuard, AdminGuard, SessionService],
  // 购物车、订单和管理模块需要使用 Guard；同时公开其依赖，供 Nest 在业务模块内解析。
  // 导出不会新增 HTTP 路由，也不意味着把 JWT 密钥发送给前端。
  exports: [AuthGuard, AdminGuard, JwtModule, SessionService],
})
/** 根模块和需要认证的业务模块通过 imports 引入该模块。 */
export class AuthModule {}
