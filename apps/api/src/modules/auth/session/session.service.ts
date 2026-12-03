/**
 * 登录会话存储：每次登录用 sid 对应 Redis 中的一条 Hash 记录。
 * JWT 证明凭证由本服务签发，Redis 则决定这次登录现在是否仍然有效，这就是“有状态”。
 * 业务调用方只使用 create/get/rotate/revoke，不需要自己管理 Redis 连接和键名。
 */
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

/** 业务层使用的会话资料；刷新摘要由本服务内部维护，不随此对象返回。 */
export interface LoginSession {
  /** 登录所属的用户 ID，应与已验签 JWT 的 sub 一致。 */
  userId: string;
  /** 初次登录时的 Unix 秒时间戳，用于理解或追踪会话创建时间。 */
  createdAt: number;
  /** 初次登录确定的 Unix 秒截止时间，续期时保持不变。 */
  expiresAt: number;
}

/**
 * Redis 原子轮换脚本，不能改成先 HGET 再由 Node 判断并 HSET 的三步请求。
 * 否则两个 API 进程可能同时读到同一个旧摘要，并各自认为刷新成功。
 * KEYS[1] 为会话键；ARGV[1] 为提交的旧令牌摘要；ARGV[2] 为候选新令牌摘要。
 * 返回 1 表示成功，0 表示记录不存在，-1 表示摘要不符且已撤销该会话。
 * 采用严格重放规则：两个请求并发提交同一旧令牌，后一个也会撤销前一个刚轮换的会话。
 */
const rotateRefreshToken = `
-- Redis 会在脚本执行期间连续完成这些命令，不与其他客户端命令交错执行。
local currentHash = redis.call('HGET', KEYS[1], 'refreshHash')
if not currentHash then
  -- 记录可能已过期或被退出操作删除，不能为它重新创建会话。
  return 0
end
if currentHash ~= ARGV[1] then
  -- ~= 表示“不相等”。签名有效但摘要已旧，按重放处理并撤销整个 sid。
  redis.call('DEL', KEYS[1])
  return -1
end
-- HSET 只替换摘要，不会重置该键原有的过期时间。
redis.call('HSET', KEYS[1], 'refreshHash', ARGV[2])
return 1
`;

/** Nest 默认复用同一服务实例，内部 Redis 连接也随应用启动和关闭。 */
@Injectable()
export class SessionService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(SessionService.name);
  private readonly client = createClient({
    // 本机连接 Docker 映射端口；容器中由 Compose 覆盖为 redis://redis:6379。
    url: process.env.REDIS_URL ?? 'redis://127.0.0.1:63799',
    // 断线时不积压认证命令，避免恢复连接后才执行已经过时的刷新或退出请求。
    disableOfflineQueue: true,
    // 单次连接尝试最多等五秒；后续重连行为由客户端默认策略管理。
    socket: { connectTimeout: 5000 },
  });

  /**
   * Nest 初始化模块时调用；await connect() 让 Redis 连接就绪后再开始提供 HTTP 服务。
   * 必须监听 error 事件；这里只记固定文案，避免把带密码的连接串写入日志。
   */
  async onModuleInit() {
    this.client.on('error', () => this.logger.error('Redis 会话连接异常。'));
    await this.client.connect();
  }

  /** main.ts 开启关闭钩子后，Nest 停止应用时调用此方法，释放仍打开的 Redis 连接。 */
  async onModuleDestroy() {
    if (this.client.isOpen) this.client.destroy();
  }

  /**
   * 创建 auth:session:<sid> Hash，并设置与 Refresh Token 一致的绝对截止时间。
   * MULTI/EXEC 将写字段和设置过期时间一起执行，避免正常写入时留下没有 TTL 的会话。
   * Redis 只保存刷新令牌摘要，不存原始 JWT；会话并不是可直接登录的令牌仓库。
   */
  async create(sessionId: string, session: LoginSession, refreshToken: string) {
    this.ensureReady();
    await this.client
      .multi()
      .hSet('auth:session:' + sessionId, {
        userId: session.userId,
        // Redis Hash 字段以字符串保存，读取回业务层时再转成 number。
        createdAt: String(session.createdAt),
        expiresAt: String(session.expiresAt),
        refreshHash: this.hash(refreshToken),
      })
      // EXPIREAT 接收 Unix 秒；不是“从现在再等多少秒”，刷新时也不重新计时。
      .expireAt('auth:session:' + sessionId, session.expiresAt)
      .exec();
  }

  /**
   * 查询并验证会话，供 AuthGuard 和刷新流程共用。
   * 调用前应先完成 JWT 验签；这里继续确认记录存在、所属用户一致且尚未截止。
   * 因为每个受保护请求都会查这里，删除 Redis 键即可拒绝旧 JWT 的后续请求。
   */
  async get(sessionId: string, userId: string): Promise<LoginSession> {
    this.ensureReady();
    // 键不存在时 hGetAll 返回空对象，record.userId 就是 undefined，同样会被下面拒绝。
    const record = await this.client.hGetAll('auth:session:' + sessionId);
    if (
      record.userId !== userId ||
      // 显式检查截止时间，不把业务判断完全寄托在 Redis 的过期删除行为上。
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

  /**
   * 消费旧刷新令牌并登记新摘要；比较与写入全部在 Redis 的 Lua 脚本中完成。
   * 传入的旧令牌必须已在 AuthService 验签和检查用途，防止无效输入任意撤销会话。
   * 严格轮换的代价：响应丢失后再提交旧令牌也会被视为重放，需要重新登录。
   */
  async rotate(sessionId: string, oldToken: string, newToken: string) {
    this.ensureReady();
    const result = await this.client.eval(rotateRefreshToken, {
      // keys 与 arguments 分开传参，不把客户端输入拼进 Lua 源码。
      keys: ['auth:session:' + sessionId],
      arguments: [this.hash(oldToken), this.hash(newToken)],
    });
    // 只有返回 1 才允许把候选新令牌交给客户端，0/-1 均交给异常过滤器返回 401。
    if (result !== 1) {
      throw new UnauthorizedException('刷新令牌已失效，请重新登录。');
    }
  }

  /**
   * 退出只删除当前 sid，其他独立登录保持有效；不存在的键再次 DEL 也不会出错。
   * JWT 本身没有被修改，后续请求会因查不到会话而失败；已通过 Guard 的业务不会被回滚。
   */
  async revoke(sessionId: string) {
    this.ensureReady();
    await this.client.del('auth:session:' + sessionId);
  }

  /**
   * 将高熵签名令牌转成固定长度 SHA256 十六进制摘要，用于判断是否是当前刷新令牌。
   * 它不是用户密码处理方法：短密码继续使用 password.ts 的 scrypt 加盐派生。
   */
  private hash(token: string) {
    return createHash('sha256').update(token).digest('hex');
  }

  /**
   * 连接未就绪时明确抛 503，而不是跳过会话检查后放行。
   * 这是发命令前的快速检查；若检查后才断线，命令自身仍会抛出错误，由全局过滤器处理。
   */
  private ensureReady() {
    if (!this.client.isReady) {
      throw new ServiceUnavailableException('登录服务暂时不可用，请稍后重试。');
    }
  }
}
