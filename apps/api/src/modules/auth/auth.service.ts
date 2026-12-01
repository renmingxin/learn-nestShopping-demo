/** 处理注册、凭证验证和用户公开信息，把密码摘要限制在后端。 */
import {
  ConflictException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { randomUUID } from 'node:crypto';
import type { AuthSession, PublicUser } from '@shop/contracts';
import { PrismaService } from '../../database/prisma.service.js';
import { Prisma } from '../../generated/prisma/client.js';
import type { LoginDto, RegisterDto } from './dto/credentials.dto.js';
import { hashPassword, verifyPassword } from './password.js';
import { SessionService } from './session/session.service.js';
import {
  accessTokenTtlSeconds,
  refreshTokenTtlSeconds,
} from './session/browser-session.js';

/** 每种令牌明确标记用途，Guard 只接受 access，刷新接口只接受 refresh。 */
interface TokenClaims {
  sub: string;
  sid: string;
  type: 'access' | 'refresh';
}

const publicUser = { id: true, email: true, role: true } as const;

@Injectable()
export class AuthService {
  /** 数据库和签名器由 Nest 注入，避免自行创建连接或读密钥。 */
  constructor(
    private readonly db: PrismaService,
    private readonly jwt: JwtService,
    private readonly sessions: SessionService,
  ) {}

  /** 直接创建用户并翻译唯一性错误，数据库负责并发下的最终判定。 */
  async register({ email, password }: RegisterDto): Promise<AuthSession> {
    const passwordHash = await hashPassword(password);
    try {
      const user = await this.db.user.create({
        data: { email, passwordHash },
        select: publicUser,
      });
      return await this.issueSession(user);
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new ConflictException('该邮箱已经注册。');
      }
      throw error;
    }
  }

  /** 统一返回登录失败文案，并在签发之前构造公开响应。 */
  async login({ email, password }: LoginDto): Promise<AuthSession> {
    const user = await this.db.user.findUnique({
      where: { email },
      select: { ...publicUser, passwordHash: true },
    });
    const matches = await verifyPassword(password, user?.passwordHash);
    if (!user || !matches)
      throw new UnauthorizedException('邮箱或密码不正确。');
    return this.issueSession({
      id: user.id,
      email: user.email,
      role: user.role,
    });
  }

  /** 用服务端的用户 ID 查询当前资料，响应中没有 passwordHash。 */
  async me(id: string): Promise<PublicUser> {
    const user = await this.db.user.findUnique({
      where: { id },
      select: publicUser,
    });
    if (!user) throw new UnauthorizedException('账号已失效。');
    return user;
  }

  /** 刷新时先验签并读取会话，再原子替换 Redis 摘要，最后交付新令牌。 */
  async refresh(refreshToken?: string): Promise<AuthSession> {
    if (!refreshToken) throw new UnauthorizedException('请重新登录。');
    const claims = await this.verifyToken(refreshToken, 'refresh');
    const session = await this.sessions.get(claims.sid, claims.sub);
    const user = await this.me(claims.sub);
    const tokens = await this.signTokens(user, claims.sid, session.expiresAt);
    await this.sessions.rotate(claims.sid, refreshToken, tokens.refreshToken);
    return tokens;
  }

  /** 即使 Access Token 已过期，也可用有签名的凭证撤销所属会话。 */
  async logout(token: string | undefined, type: 'access' | 'refresh') {
    if (!token) return;
    let claims: TokenClaims;
    try {
      claims = await this.verifyToken(token, type, true);
    } catch (error) {
      if (error instanceof UnauthorizedException) return;
      throw error;
    }
    await this.sessions.revoke(claims.sid);
  }

  /** 每次登录创建新的 sid，七天后这个会话自动过期。 */
  private async issueSession(user: PublicUser): Promise<AuthSession> {
    const sessionId = randomUUID();
    const createdAt = Math.floor(Date.now() / 1000);
    const expiresAt = createdAt + refreshTokenTtlSeconds;
    const tokens = await this.signTokens(user, sessionId, expiresAt);
    await this.sessions.create(
      sessionId,
      { userId: user.id, createdAt, expiresAt },
      tokens.refreshToken,
    );
    return tokens;
  }

  /** 两种 JWT 使用独立随机 jti，刷新发生在同一秒时也会生成不同令牌。 */
  private async signTokens(
    user: PublicUser,
    sessionId: string,
    expiresAt: number,
  ): Promise<AuthSession> {
    const issuedAt = Math.floor(Date.now() / 1000);
    const remaining = expiresAt - issuedAt;
    if (remaining <= 0)
      throw new UnauthorizedException('会话已过期，请重新登录。');
    const expiresIn = Math.min(accessTokenTtlSeconds, remaining);
    const accessToken = await this.jwt.signAsync(
      { sub: user.id, sid: sessionId, type: 'access', iat: issuedAt },
      { expiresIn, jwtid: randomUUID() },
    );
    const refreshToken = await this.jwt.signAsync(
      { sub: user.id, sid: sessionId, type: 'refresh', iat: issuedAt },
      { expiresIn: remaining, jwtid: randomUUID() },
    );
    return {
      accessToken,
      refreshToken,
      expiresIn,
      refreshExpiresIn: remaining,
      user,
    };
  }

  /** 签名、用途和用户字段都通过后，才能操作对应的 Redis 会话。 */
  private async verifyToken(
    token: string | undefined,
    type: TokenClaims['type'],
    ignoreExpiration = false,
  ): Promise<TokenClaims> {
    if (!token) throw new UnauthorizedException('请重新登录。');
    try {
      const claims = await this.jwt.verifyAsync<TokenClaims>(token, {
        ignoreExpiration,
      });
      if (
        claims.type !== type ||
        typeof claims.sub !== 'string' ||
        typeof claims.sid !== 'string'
      ) {
        throw new Error('Invalid token claims');
      }
      return claims;
    } catch {
      throw new UnauthorizedException('登录凭证已失效，请重新登录。');
    }
  }
}
