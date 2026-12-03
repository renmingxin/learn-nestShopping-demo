/**
 * 密码存储与验证：使用 Node 内置 scrypt 做带盐的慢速派生，数据库不保存密码原文。
 * scrypt 有意增加每次猜密码的计算成本；登录时重新派生再比较，不存在解密步骤。
 * 这里处理用户选择的密码，与 Redis 中对高熵 Refresh Token 做 SHA256 摘要的用途不同。
 */
import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

// 注册和新建教学管理员统一要求六个字符，按本项目的教学需求设置。
// u 模式按 Unicode 码点匹配；密码不是限定为六个数字，也不会自动 trim 或改大小写。
export const newPasswordPattern = /^.{6}$/u;

const derive = promisify(
  /**
   * 把 scrypt 的参数集中在一个地方，注册与登录使用相同算法和计算成本。
   * promisify 将 Node 的 error-first 回调转换成 Promise，下面就能使用 await。
   */
  (
    value: string,
    salt: Buffer,
    callback: (error: Error | null, key: Buffer) => void,
  ) => {
    scrypt(
      value,
      salt,
      // 派生出 64 字节结果；这是摘要长度，与用户密码的字符数无关。
      64,
      // N 为成本参数，r 为块大小参数，p 为并行化参数；maxmem 以字节限制内存预算。
      { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 },
      callback,
    );
  },
);

/**
 * 注册/创建管理员时调用，返回“十六进制盐:十六进制派生结果”，作为 passwordHash 存储。
 * 每次生成独立的随机盐，相同密码也会得到不同结果；盐不需要保密，但必须一同保存。
 */
export async function hashPassword(password: string) {
  const salt = randomBytes(16);
  const key = await derive(password, salt);
  return salt.toString('hex') + ':' + key.toString('hex');
}

/**
 * 登录时按已存的盐重新派生，并与已存摘要比较，结果只返回 true/false。
 * @param encoded 数据库的 passwordHash；账号不存在时可能为 undefined。
 * 账号不存在时仍执行一次派生，使失败路径的计算成本接近，不代表能完全消除时间差异。
 */
export async function verifyPassword(password: string, encoded?: string) {
  const [saltHex, keyHex] = encoded?.split(':') ?? [];
  // Buffer 按十六进制还原原始盐；未知账号使用固定空盐完成同等参数的计算。
  const salt = saltHex ? Buffer.from(saltHex, 'hex') : Buffer.alloc(16);
  const actual = await derive(password, salt);
  if (!keyHex) return false;

  const expected = Buffer.from(keyHex, 'hex');
  // timingSafeEqual 要求字节长度相同，且避免普通逐字节比较“匹配到哪里就退出”的行为。
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}
