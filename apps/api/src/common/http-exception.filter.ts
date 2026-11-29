/** 在 HTTP 请求边界集中处理业务异常、校验错误和未预期的异常。 */
import { Catch, HttpException, HttpStatus, Logger, type ArgumentsHost, type ExceptionFilter, type HttpServer } from '@nestjs/common';
import type { ApiFailure } from '@shop/contracts';

@Catch()
export class HttpExceptionFilter implements ExceptionFilter<unknown> {
  private readonly logger = new Logger(HttpExceptionFilter.name);

  /** 接收当前应用的 HTTP 适配器，用 Nest 提供的方法写响应。 */
  constructor(private readonly httpAdapter: HttpServer) {}

  /** 保留业务异常的状态码，并将未知异常转换成统一的 500 响应。 */
  catch(exception: unknown, host: ArgumentsHost): void {
    const response = host.switchToHttp().getResponse();
    const body = this.toFailure(exception);

    if (this.httpAdapter.isHeadersSent(response)) {
      this.httpAdapter.end(response);
      return;
    }
    this.httpAdapter.reply(response, body, body.statusCode);
  }

  /** 对客户端公开必要的错误信息，内部错误的堆栈留在服务端日志。 */
  private toFailure(exception: unknown): ApiFailure {
    const httpException = exception instanceof HttpException ? exception : undefined;
    const statusCode = httpException?.getStatus() ?? HttpStatus.INTERNAL_SERVER_ERROR;
    if (statusCode >= HttpStatus.INTERNAL_SERVER_ERROR) {
      const stack = exception instanceof Error ? exception.stack : undefined;
      this.logger.error(`请求处理失败（HTTP ${statusCode}）。`, stack);
      return { success: false, statusCode, message: '服务器内部错误。', errors: [] };
    }

    // Express 的解析异常可能包含原始请求片段，给客户端返回固定说明。
    const cause = httpException?.cause;
    if (statusCode === HttpStatus.BAD_REQUEST && (cause instanceof SyntaxError || cause instanceof URIError)) {
      return { success: false, statusCode, message: '请求格式不正确。', errors: [] };
    }

    // ValidationPipe 会返回 message 数组。业务异常通常只有一条文字说明。
    const payload = httpException?.getResponse();
    const description = typeof payload === 'object' && payload !== null && 'message' in payload
      ? payload.message
      : payload;
    const errors = Array.isArray(description)
      ? description.filter((item): item is string => typeof item === 'string')
      : [];
    const message = errors.length > 0
      ? '请求参数校验失败。'
      : typeof description === 'string' ? description : '请求失败。';
    return { success: false, statusCode, message, errors };
  }
}
