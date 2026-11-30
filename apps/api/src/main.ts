/** NestJS 的进程入口，负责配置 HTTP 应用，再交给网卡监听。 */
import 'reflect-metadata';
import { loadEnvFile } from 'node:process';
import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import { AppModule } from './app.module.js';
import { ApiResponseInterceptor } from './common/api-response.interceptor.js';
import { HttpExceptionFilter } from './common/http-exception.filter.js';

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
  //全局拦截器 成功结果和请求异常都在全局处理，各控制器只负责自己返回的业务数据。
  app.useGlobalInterceptors(new ApiResponseInterceptor());
  //全局过滤器 处理所有 HTTP 请求，确保 HTTP 输入在运行时才出现。未知字段使请求失败，并避免错误响应回显输入值。
  app.useGlobalFilters(new HttpExceptionFilter(app.getHttpAdapter()));
  //全局管道 处理所有 HTTP 请求，确保 HTTP 输入在运行时才出现。未知字段使请求失败，并避免错误响应回显输入值。
  app.useGlobalPipes(new ValidationPipe({
    transform: true,//自动转换输入值为指定类型。
    whitelist: true,//自动移除未知字段。
    forbidNonWhitelisted: true,//拒绝未知字段。
    validationError: { target: false, value: false },//验证错误，不返回目标对象和值，只返回错误信息。
  }));
  app.enableShutdownHooks();//在应用关闭时，等待所有异步操作完成。
  //如果未指定主机，默认监听所有 IP 地址。
  await app.listen(Number(process.env.PORT ?? 3000), process.env.HOST ?? '127.0.0.1');
}

await bootstrap();
