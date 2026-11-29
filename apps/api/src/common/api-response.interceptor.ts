/** 将 Controller 返回的业务值包装成公开的 HTTP 成功响应。 */
import { Injectable, type CallHandler, type ExecutionContext, type NestInterceptor } from '@nestjs/common';
import { map, type Observable } from 'rxjs';
import type { ApiSuccess } from '@shop/contracts';

@Injectable()
export class ApiResponseInterceptor implements NestInterceptor<unknown, ApiSuccess<unknown>> {
  /** 读取 Nest 为路由设置的状态码，使 200 和创建资源的 201 都能保留。 */
  intercept(context: ExecutionContext, next: CallHandler<unknown>): Observable<ApiSuccess<unknown>> {
    const response = context.switchToHttp().getResponse<{ statusCode: number }>();
    // map 只处理成功值。异常沿请求链交给全局过滤器。
    return next.handle().pipe(
      map((data): ApiSuccess<unknown> => ({
        success: true,
        statusCode: response.statusCode,
        message: '请求成功。',
        data: data ?? null,
      })),
    );
  }
}
