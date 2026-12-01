/** 健康路由提供最短 HTTP 请求路径，方便从浏览器一直跟到 Controller。 */
import { Controller, Get } from '@nestjs/common';
import type { Health } from '@shop/contracts';

@Controller('health')
export class HealthController {
  /** 返回进程状态，供开发代理和启动检查调用。 */
  @Get()
  getHealth(): Health {
    return { status: 'ok', service: 'nest-shopping-api' };
  }
}
