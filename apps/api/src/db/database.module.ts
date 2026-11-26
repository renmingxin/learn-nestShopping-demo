/** 模块显式导出 PrismaService，业务模块需导入它才能访问数据库。 */
import { Module } from '@nestjs/common';
import { PrismaService } from './prisma.service.js';

@Module({ providers: [PrismaService], exports: [PrismaService] })
export class DatabaseModule {}
