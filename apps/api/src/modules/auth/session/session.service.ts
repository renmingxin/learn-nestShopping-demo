/** Redis 保存每次登录的会话。JWT 中的 sid 指向这里的一条记录。 */
import {
  Injectable,
  Logger,
  ServiceUnavailableException,
  UnauthorizedException,
  type OnModuleInit,
  type OnModuleDestroy,
} from '@nestjs/common';
import { createHash } from 'node:crypto';
import { createClient } from 'redis';

/** 一个登录会话的绝对截止时间，刷新时继续沿用这个时间。 */
export interface LoginSession {
  userId: string;
  createdAt: number;
  expiresAt: number;
}

// Lua 让比较旧摘要、替换摘要或撤销会话在 Redis 内一次完成。
// 两个 API 进程同时刷新时，也只有一个能用同一份旧令牌成功轮换。
const rotateRefreshToken = `
local currentHash = redis.call('HGET', KEYS[1], 'refreshHash')
if not currentHash then
  return 0
end
if currentHash ~= ARGV[1] then
  redis.call('DEL', KEYS[1])
  return -1
end
redis.call('HSET', KEYS[1], 'refreshHash', ARGV[2])
return 1
`;

@Injectable()
export class SessionService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(SessionService.name);
  private readonly client = createClient({
    url: process.env.REDIS_URL ?? 'redis://127.0.0.1:63799',
    disableOfflineQueue: true,
    socket: { connectTimeout: 5000 },
  });

  /** Redis 连接就绪后再启动 API。连接错误只记录固定文字，避免输出连接密码。 */
  async onModuleInit() {
    this.client.on('error', () => this.logger.error('Redis 会话连接异常。'));
    await this.client.connect();
  }

  /** Nest 关闭进程时释放 Redis 连接。 */
  async onModuleDestroy() {
    if (this.client.isOpen) this.client.destroy();
  }

  /** 登录时原子写入字段和截止时间，Redis 只保存刷新令牌的 SHA256 摘要。 */
  async create(sessionId: string, session: LoginSession, refreshToken: string) {
    this.ensureReady();
    await this.client
      .multi()
      .hSet('auth:session:' + sessionId, {
        userId: session.userId,
        createdAt: String(session.createdAt),
        expiresAt: String(session.expiresAt),
        refreshHash: this.hash(refreshToken),
      })
      .expireAt('auth:session:' + sessionId, session.expiresAt)
      .exec();
  }

  /** 受保护请求先验 JWT，再确认 Redis 中的会话仍存在且属于这个用户。 */
  async get(sessionId: string, userId: string): Promise<LoginSession> {
    this.ensureReady();
    const record = await this.client.hGetAll('auth:session:' + sessionId);
    if (
      record.userId !== userId ||
      Number(record.expiresAt) <= Date.now() / 1000
    ) {
      throw new UnauthorizedException('会话已失效，请重新登录。');
    }
    return {
      userId,
      createdAt: Number(record.createdAt),
      expiresAt: Number(record.expiresAt),
    };
  }

  /** 轮换只更新摘要，保留最初的七天截止时间。旧令牌重放会撤销整个会话。 */
  async rotate(sessionId: string, oldToken: string, newToken: string) {
    this.ensureReady();
    const result = await this.client.eval(rotateRefreshToken, {
      keys: ['auth:session:' + sessionId],
      arguments: [this.hash(oldToken), this.hash(newToken)],
    });
    if (result !== 1) {
      throw new UnauthorizedException('刷新令牌已失效，请重新登录。');
    }
  }

  /** 退出时删除当前设备的会话，多次退出也可以安全执行。 */
  async revoke(sessionId: string) {
    this.ensureReady();
    await this.client.del('auth:session:' + sessionId);
  }

  /** 令牌本身是高熵签名凭证，摘要用于比较，Redis 中不保留原始令牌。 */
  private hash(token: string) {
    return createHash('sha256').update(token).digest('hex');
  }

  /** 会话存储不可用时拒绝认证，客户端可稍后重试。 */
  private ensureReady() {
    if (!this.client.isReady) {
      throw new ServiceUnavailableException('登录服务暂时不可用，请稍后重试。');
    }
  }
}
