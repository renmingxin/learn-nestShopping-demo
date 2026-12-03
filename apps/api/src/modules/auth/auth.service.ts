/**
 * 认证业务层：校验账号密码、签发两种 JWT、创建/刷新/撤销 Redis 会话。
 * Controller 负责 HTTP 和 Cookie，本文件不依赖 Request/Response，方便单独理解业务流程。
 * 阅读顺序：login → issueSession → signTokens；续期时看 refresh → SessionService.rotate。
 */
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

/** 应用关心的 JWT 载荷。iat、exp、jti、iss、aud 由签名配置和签发方法补充。 */
interface TokenClaims {
  /** subject：用户 ID，表示“谁登录了”。 */
  sub: string;
  /** session ID：本次登录的唯一 ID，对应 Redis 的 auth:session:<sid>。 */
  sid: string;
  /** 两种令牌共用签名配置，所以必须检查用途，防止刷新令牌直接访问业务接口。 */
  type: 'access' | 'refresh';
}

// 每次只查询这些公开字段，避免 passwordHash 跟着用户对象被误传到前端。
// as const 保留 true 的字面量类型，让 Prisma 能推断 select 对应的返回字段。
const publicUser = { id: true, email: true, role: true } as const;

/** Nest 管理的业务服务，通过构造函数取得数据库、JWT 签名器和会话存储。 */
@Injectable()
export class AuthService {
  /** 复用模块提供的实例，避免每次请求都新建数据库或 Redis 连接。 */
  constructor(
    private readonly db: PrismaService,
    private readonly jwt: JwtService,
    private readonly sessions: SessionService,
  ) {}

  /**
   * 创建账号并自动登录，返回值稍后由 Controller 写入 Cookie 或返回给终端。
   * 邮箱已在 DTO 中规范化，数据库唯一约束负责处理两个请求同时注册的竞争。
   */
  async register({ email, password }: RegisterDto): Promise<AuthSession> {
    // 数据库只存加盐后的密码摘要；登录时重新派生并比较，不需要“解密密码”。
    const passwordHash = await hashPassword(password);
    try {
      const user = await this.db.user.create({
        data: { email, passwordHash },
        select: publicUser,
      });
      // await 让会话创建失败也走下面的 catch；只有 P2002 被翻译，其他异常继续抛出。
      // PostgreSQL 与 Redis 没有共用事务：若此处 Redis 失败，账号可能已创建，可稍后登录。
      return await this.issueSession(user);
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        // P2002 是 Prisma 的唯一约束错误，转换成 HTTP 409，交给全局异常过滤器输出。
        throw new ConflictException('该邮箱已经注册。');
      }
      throw error;
    }
  }

  /**
   * 查用户 → 验证密码 → 创建独立登录会话。
   * 邮箱不存在和密码错误都返回同一条 401 文案，避免直接透露账号是否存在。
   */
  async login({ email, password }: LoginDto): Promise<AuthSession> {
    const user = await this.db.user.findUnique({
      where: { email },
      select: { ...publicUser, passwordHash: true },
    });
    // 即使没有这个用户，verifyPassword 也执行一次 scrypt，使失败路径的计算成本接近。
    const matches = await verifyPassword(password, user?.passwordHash);
    if (!user || !matches)
      throw new UnauthorizedException('邮箱或密码不正确。');
    // 显式构造公开用户，阻止查询时临时取出的 passwordHash 进入响应。
    return this.issueSession({
      id: user.id,
      email: user.email,
      role: user.role,
    });
  }

  /**
   * 按已验证的用户 ID 获取最新公开资料，供页面恢复登录态或刷新令牌时使用。
   * 不把邮箱、角色长期写死在 JWT 中；用户被删除后也不能继续刷新登录。
   */
  async me(id: string): Promise<PublicUser> {
    const user = await this.db.user.findUnique({
      where: { id },
      select: publicUser,
    });
    if (!user) throw new UnauthorizedException('账号已失效。');
    return user;
  }

  /**
   * 用仍有效的 Refresh Token 换取下一组令牌，保持原 sid 和七天绝对截止时间。
   * 只有 Redis 完成原子轮换后才交付新令牌，确保同一个旧令牌最多成功使用一次。
   */
  async refresh(refreshToken?: string): Promise<AuthSession> {
    if (!refreshToken) throw new UnauthorizedException('请重新登录。');
    // 先验签和检查用途，不能拿客户端随便传来的 sid 去删除或修改 Redis 会话。
    const claims = await this.verifyToken(refreshToken, 'refresh');
    const session = await this.sessions.get(claims.sid, claims.sub);
    const user = await this.me(claims.sub);
    // 先准备候选令牌；签名失败时还没有消费旧摘要，客户端仍可稍后重试。
    const tokens = await this.signTokens(user, claims.sid, session.expiresAt);
    // 真正的竞争判断在 Redis 内完成。比较失败会抛 401，下面的 return 不会执行。
    await this.sessions.rotate(claims.sid, refreshToken, tokens.refreshToken);
    return tokens;
  }

  /**
   * 撤销凭证所属的登录会话，多次退出都可调用。
   * 退出允许忽略到期时间，但仍检查签名、签发方、接收方、用途和 sid。
   * 这样 Access Token 到期后仍可退出，也不会让伪造凭证撤销别人的会话。
   */
  async logout(token: string | undefined, type: 'access' | 'refresh') {
    if (!token) return;
    let claims: TokenClaims;
    try {
      claims = await this.verifyToken(token, type, true);
    } catch (error) {
      // 缺失/损坏的凭证没有可确认的会话；浏览器仍可继续清除本地 Cookie。
      if (error instanceof UnauthorizedException) return;
      throw error;
    }
    // Redis 故障要继续抛出，不能向页面承诺“已退出”，实际却没有撤销服务端会话。
    await this.sessions.revoke(claims.sid);
  }

  /**
   * 为一次登录分配 sid，签发令牌并将会话写入 Redis。
   * 同一账号重复登录会创建不同 sid，因此退出一个会话不会自动退出另一个会话。
   */
  private async issueSession(user: PublicUser): Promise<AuthSession> {
    const sessionId = randomUUID();
    // Date.now() 是毫秒，JWT 和 Redis EXPIREAT 使用 Unix 秒，这里统一换算。
    const createdAt = Math.floor(Date.now() / 1000);
    const expiresAt = createdAt + refreshTokenTtlSeconds;
    const tokens = await this.signTokens(user, sessionId, expiresAt);
    // 必须等 Redis 写入成功再返回，否则浏览器会拿到无法通过 Guard 的令牌。
    await this.sessions.create(
      sessionId,
      { userId: user.id, createdAt, expiresAt },
      tokens.refreshToken,
    );
    return tokens;
  }

  /**
   * 只负责生成令牌，不读写 Redis；登录和刷新复用这一步。
   * @param user 已过滤密码摘要的用户资料。
   * @param sessionId 当前登录的 sid，刷新时沿用。
   * @param expiresAt 初次登录确定的 Unix 秒截止时间，刷新不能把它向后推。
   * @returns 两种 JWT、以秒计的剩余有效期，以及公开用户资料。
   */
  private async signTokens(
    user: PublicUser,
    sessionId: string,
    expiresAt: number,
  ): Promise<AuthSession> {
    // 两种令牌共享本轮 iat，保证 refresh 的 exp = iat + remaining = 会话截止时间。
    const issuedAt = Math.floor(Date.now() / 1000);
    const remaining = expiresAt - issuedAt;
    if (remaining <= 0)
      throw new UnauthorizedException('会话已过期，请重新登录。');
    // Access Token 平时有效 15 分钟，接近会话截止时缩短，避免超出七天总期限。
    const expiresIn = Math.min(accessTokenTtlSeconds, remaining);
    // JWT 是签名后的可读数据，不是加密保险箱；这里只放身份和会话 ID，不放密码。
    // 独立随机 jti 防止同一秒、同一 sid 签出完全相同的令牌，确保轮换确实换了值。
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

  /**
   * 验证 JWT 并检查应用载荷，验证 Redis 会话的工作由调用方继续完成。
   * verifyAsync 使用 AuthModule 的 HS256、issuer、audience 配置，并默认检查 exp。
   * @param ignoreExpiration 仅退出流程传 true；登录续期必须继续检查是否过期。
   */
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
      // 泛型只是编译期提示，不能证明外部数据真的有这些字段，所以仍需运行时检查。
      if (
        claims.type !== type ||
        typeof claims.sub !== 'string' ||
        typeof claims.sid !== 'string'
      ) {
        throw new Error('Invalid token claims');
      }
      return claims;
    } catch {
      // 不把签名器内部错误或原始令牌暴露给客户端，统一交给异常过滤器输出 401。
      throw new UnauthorizedException('登录凭证已失效，请重新登录。');
    }
  }
}
