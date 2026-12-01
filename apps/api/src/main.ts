/** NestJS 的进程入口，负责配置 HTTP 应用，再交给网卡监听。 */
import 'reflect-metadata';
import { loadEnvFile } from 'node:process';
import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import cookieParser from 'cookie-parser';
import { AppModule } from './app.module.js';
import { ApiResponseInterceptor } from './common/interceptors/api-response.interceptor.js';
import { HttpExceptionFilter } from './common/filters/http-exception.filter.js';

/** 统一挂载 /api，使浏览器在开发和容器环境始终使用同一组路径。 */
async function bootstrap() {
  // 开发进程和构建后的进程共用同一条配置逻辑。已有进程变量优先。
  try {
    loadEnvFile();
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
  }

  const app = await NestFactory.create(AppModule);
  app.setGlobalPrefix('api');
  // 中间件解析请求头，认证 Guard 可以直接读取 request.cookies。
  app.use(cookieParser());
  // 成功拦截器包装控制器返回的业务数据。
  app.useGlobalInterceptors(new ApiResponseInterceptor());
  // 异常过滤器统一输出错误状态码和响应体。
  app.useGlobalFilters(new HttpExceptionFilter());
  // 校验管道在调用控制器前构造并校验 DTO。
  app.useGlobalPipes(
    new ValidationPipe({
      transform: true,
      whitelist: true,
      forbidNonWhitelisted: true,
      validationError: { target: false, value: false },
    }),
  );
  // 让 Nest 在进程关闭时执行 Prisma 等模块的清理方法。
  app.enableShutdownHooks();
  // 本机调试默认监听回环地址，容器通过 HOST 指定监听地址。
  await app.listen(
    Number(process.env.PORT ?? 3000),
    process.env.HOST ?? '127.0.0.1',
  );
}

await bootstrap();
