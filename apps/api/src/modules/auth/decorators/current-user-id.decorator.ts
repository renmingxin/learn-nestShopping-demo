/**
 * 控制器参数装饰器：把 Guard 写入 request.auth 的用户 ID 交给路由方法。
 * 例如 me(@CurrentUserId() userId: string)，可省去每个控制器都写 Request 和类型断言。
 * 它只读取已建立的身份，不会自己执行认证，因此路由仍需使用 AuthGuard。
 */
import {
  createParamDecorator,
  UnauthorizedException,
  type ExecutionContext,
} from '@nestjs/common';
import type { AuthRequest } from '../guards/auth.guard.js';

/** createParamDecorator 的回调在 Nest 解析控制器参数时执行，处于 Guard 成功之后。 */
export const CurrentUserId = createParamDecorator(
  (_data: unknown, context: ExecutionContext) => {
    // _data 是装饰器可接收的附加配置，本项目未使用；context 提供当前 HTTP 请求。
    const userId = context.switchToHttp().getRequest<AuthRequest>().auth?.sub;
    // 防御性检查：误把装饰器放到没有认证的路由上时，也不能把空身份交给业务层。
    if (!userId) throw new UnauthorizedException('请先登录。');
    return userId;
  },
);
