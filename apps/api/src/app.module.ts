/** 根模块是 Nest 依赖图的入口。在这里能看到应用由哪些业务模块组成。 */
import { Module } from '@nestjs/common';
import { HealthController } from './health.controller.js';

@Module({ controllers: [HealthController] })
export class AppModule {}
