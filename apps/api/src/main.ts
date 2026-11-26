/** NestJS 的进程入口，负责配置 HTTP 应用，再交给网卡监听。 */
import 'reflect-metadata';
import { loadEnvFile } from 'node:process';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';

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
  app.enableShutdownHooks();
  await app.listen(Number(process.env.PORT ?? 3000), process.env.HOST ?? '127.0.0.1');
}

await bootstrap();
