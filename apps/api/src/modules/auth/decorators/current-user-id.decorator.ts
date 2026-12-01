/** 自定义参数装饰器统一提取 AuthGuard 已验证的用户 ID。 */
import {
  createParamDecorator,
  UnauthorizedException,
  type ExecutionContext,
} from '@nestjs/common';
import type { AuthRequest } from '../guards/auth.guard.js';

/** 读取 Guard 放入请求上下文的身份，避免各控制器重复读 header。 */
export const CurrentUserId = createParamDecorator(
  (_data: unknown, context: ExecutionContext) => {
    const userId = context.switchToHttp().getRequest<AuthRequest>().auth?.sub;
    if (!userId) throw new UnauthorizedException('请先登录。');
    return userId;
  },
);
