/** 健康模块提供启动和代理检查使用的 HTTP 入口。 */
import { Module } from '@nestjs/common';
import { HealthController } from './health.controller.js';

@Module({ controllers: [HealthController] })
export class HealthModule {}
