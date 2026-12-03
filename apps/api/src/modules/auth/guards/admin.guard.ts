/**
 * 管理员授权：认证回答“是谁”，此 Guard 继续回答“此人现在能否执行管理操作”。
 * 管理路由应按 @UseGuards(AuthGuard, AdminGuard) 的顺序使用，先认证再授权。
 * 角色从数据库读取，调整权限后无需等 JWT 到期，下一次管理请求就会使用新角色。
 */
import {
  ForbiddenException,
  Injectable,
  type CanActivate,
  type ExecutionContext,
} from '@nestjs/common';
import { PrismaService } from '../../../database/prisma.service.js';
import type { AuthRequest } from './auth.guard.js';

/** 仅负责 ADMIN 权限判断，不重复验 JWT 或创建登录会话。 */
@Injectable()
export class AdminGuard implements CanActivate {
  /** 使用数据库中的角色，管理员权限变更后在下一个请求上生效。 */
  constructor(private readonly db: PrismaService) {}

  /**
   * 从 AuthGuard 已验证的 request.auth 取 ID，只查询授权需要的 role 字段。
   * 没有身份、账号已被删除或不是 ADMIN 都返回 403，阻止调用后续管理 Service。
   */
  async canActivate(context: ExecutionContext) {
    const id = context.switchToHttp().getRequest<AuthRequest>().auth?.sub;
    // id 不存在时短路，不拿 undefined 去查询；也不相信前端导航里显示的角色。
    const user =
      id &&
      (await this.db.user.findUnique({
        where: { id },
        select: { role: true },
      }));
    if (!user || user.role !== 'ADMIN')
      throw new ForbiddenException('此操作需要管理员权限。');
    return true;
  }
}
