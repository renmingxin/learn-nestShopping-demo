/** 管理员授权与 JWT 认证是两个决策。管理操作每次查询当前有效角色。 */
import {
  ForbiddenException,
  Injectable,
  type CanActivate,
  type ExecutionContext,
} from '@nestjs/common';
import { PrismaService } from '../../../database/prisma.service.js';
import type { AuthRequest } from './auth.guard.js';

@Injectable()
export class AdminGuard implements CanActivate {
  /** 使用数据库中的角色，管理员权限变更后在下一个请求上生效。 */
  constructor(private readonly db: PrismaService) {}

  /** AuthGuard 已先建立身份。只有角色为 ADMIN 的账号通过授权。 */
  async canActivate(context: ExecutionContext) {
    const id = context.switchToHttp().getRequest<AuthRequest>().auth?.sub;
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
