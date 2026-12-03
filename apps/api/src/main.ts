/**
 * NestJS 进程入口：读取配置、创建依赖、注册请求处理规则，最后监听端口。
 * 认证相关请求经过中间件解析 Cookie，再由 Guard 认证、Pipe 校验 DTO、Controller 执行业务。
 * 成功交给拦截器统一包装；抛出的异常交给 Exception Filter 转成统一错误响应。
 */
// Nest 的装饰器和依赖注入需要运行时元数据，在应用创建前加载。
import 'reflect-metadata';
import { loadEnvFile } from 'node:process';
import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import cookieParser from 'cookie-parser';
import { AppModule } from './app.module.js';
import { ApiResponseInterceptor } from './common/interceptors/api-response.interceptor.js';
import { HttpExceptionFilter } from './common/filters/http-exception.filter.js';

/**
 * 应用启动只执行一次，不会在每次 HTTP 请求时重复创建 Nest 或 Redis 连接。
 * await app.listen 会触发模块初始化钩子，等待数据库/Redis 服务就绪后才开始接受请求。
 */
async function bootstrap() {
  // 按进程工作目录读取 .env。本机 pnpm --filter @shop/api 执行时位于 apps/api。
  // Compose 直接注入进程环境变量；已有变量优先，不会被 .env 覆盖。
  try {
    loadEnvFile();
  } catch (error) {
    // 容器内允许没有 .env 文件，但文件权限/格式等其他加载错误应阻止启动。
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
  }

  // 由根模块构建依赖图；JWT 配置工厂此时才读取上面准备好的签名密钥。
  const app = await NestFactory.create(AppModule);
  // 开发代理和容器代理共用 /api，无需前端判断当前后端运行在哪里。
  app.setGlobalPrefix('api');
  // 将 Cookie 请求头解析成 request.cookies；这里只解析，不验证 JWT 签名。
  app.use(cookieParser());
  // Controller 返回 PublicUser 等业务值，统一包装成 { success, statusCode, message, data }。
  app.useGlobalInterceptors(new ApiResponseInterceptor());
  // 统一处理 Guard、Pipe 和业务层抛出的异常，保留 400/401/403 等真实 HTTP 状态码。
  app.useGlobalFilters(new HttpExceptionFilter());
  // 校验管道在调用控制器前构造并校验 DTO。
  app.useGlobalPipes(
    new ValidationPipe({
      // 把普通请求对象转换成 DTO 实例，执行邮箱规范化等 @Transform 逻辑。
      transform: true,
      // 以带校验装饰器的 DTO 字段作为白名单，配合下一项拒绝多传的字段。
      whitelist: true,
      forbidNonWhitelisted: true,
      // 校验错误不附带整个 DTO 或原始字段值，避免响应中回显密码/令牌。
      validationError: { target: false, value: false },
    }),
  );
  // 让 Nest 在进程关闭时执行 Prisma 和 Redis 的清理方法，释放外部连接。
  app.enableShutdownHooks();
  // 本机调试默认监听回环地址，容器通过 HOST 指定监听地址。
  await app.listen(
    Number(process.env.PORT ?? 3000),
    process.env.HOST ?? '127.0.0.1',
  );
}

await bootstrap();
