/** 使用 Node 自带 scrypt 派生密码摘要，避免额外的本机编译依赖。 */
import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

// Unicode 模式按字符匹配。注册和新建教学管理员使用同一条密码规则。
export const newPasswordPattern = /^.{6}$/u;

const derive = promisify(
  /** 固定参数挂到闭包，调用方统一使用相同成本。 */
  (
    value: string,
    salt: Buffer,
    callback: (error: Error | null, key: Buffer) => void,
  ) => {
    scrypt(
      value,
      salt,
      64,
      { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 },
      callback,
    );
  },
);

/** 随机盐让两个人即使输入相同密码，也得到不同的存储摘要。 */
export async function hashPassword(password: string) {
  const salt = randomBytes(16);
  const key = await derive(password, salt);
  return salt.toString('hex') + ':' + key.toString('hex');
}

/** 未知账号也完成一次派生，使登录失败路径的计算成本接近。 */
export async function verifyPassword(password: string, encoded?: string) {
  const [saltHex, keyHex] = encoded?.split(':') ?? [];
  const salt = saltHex ? Buffer.from(saltHex, 'hex') : Buffer.alloc(16);
  const actual = await derive(password, salt);
  if (!keyHex) return false;

  const expected = Buffer.from(keyHex, 'hex');
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}
