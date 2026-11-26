/** 处理注册、凭证验证和用户公开信息，把密码摘要限制在后端。 */
import { ConflictException, Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import type { AuthSession, PublicUser } from '@shop/contracts';
import { PrismaService } from '../db/prisma.service.js';
import { Prisma } from '../generated/prisma/client.js';
import type { CredentialsDto } from './credentials.dto.js';
import { hashPassword, verifyPassword } from './password.js';

const publicUser = { id: true, email: true, role: true } as const;

@Injectable()
export class AuthService {
  /** 数据库和签名器由 Nest 注入，避免自行创建连接或读密钥。 */
  constructor(private readonly db: PrismaService, private readonly jwt: JwtService) {}

  /** 直接创建用户并翻译唯一性错误，数据库负责并发下的最终判定。 */
  async register({ email, password }: CredentialsDto): Promise<AuthSession> {
    const passwordHash = await hashPassword(password);
    try {
      const user = await this.db.user.create({ data: { email, passwordHash }, select: publicUser });
      return await this.issueSession(user);
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException('该邮箱已经注册。');
      }
      throw error;
    }
  }

  /** 统一返回登录失败文案，并在签发之前构造公开响应。 */
  async login({ email, password }: CredentialsDto): Promise<AuthSession> {
    const user = await this.db.user.findUnique({
      where: { email }, select: { ...publicUser, passwordHash: true },
    });
    const matches = await verifyPassword(password, user?.passwordHash);
    if (!user || !matches) throw new UnauthorizedException('邮箱或密码不正确。');
    return this.issueSession({ id: user.id, email: user.email, role: user.role });
  }

  /** 用服务端的用户 ID 查询当前资料，响应中没有 passwordHash。 */
  async me(id: string): Promise<PublicUser> {
    const user = await this.db.user.findUnique({ where: { id }, select: publicUser });
    if (!user) throw new UnauthorizedException('账号已失效。');
    return user;
  }

  /** JWT 只携带稳定身份，短有效期由认证模块的配置统一控制。 */
  private async issueSession(user: PublicUser): Promise<AuthSession> {
    const accessToken = await this.jwt.signAsync({ sub: user.id });
    return { accessToken, user };
  }
}
