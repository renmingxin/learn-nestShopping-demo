/** DTO 保存运行时校验规则。TypeScript 类型在 HTTP 请求进来时已经擦除。 */
import { Transform } from 'class-transformer';
import { IsEmail, IsString, Length, Matches, MaxLength } from 'class-validator';
import { newPasswordPattern } from '../password.js';

/** 两种认证入口使用同一套邮箱规范化和校验。 */
class EmailDto {
  // 标准化发生在唯一约束前，使大小写和两侧空白使用同一个账号。
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().toLowerCase() : value,
  )
  @IsEmail({}, { message: '请输入有效的邮箱地址。' })
  @MaxLength(254, { message: '邮箱地址过长。' })
  email!: string;
}

/** 注册时约束新密码的长度，避免影响已有账号的凭证验证。 */
export class RegisterDto extends EmailDto {
  @IsString({ message: '密码应为字符串。' })
  @Matches(newPasswordPattern, { message: '注册密码必须恰好是 6 个字符。' })
  password!: string;
}

/** 登录接受既有长度，密码是否正确由数据库中的摘要决定。 */
export class LoginDto extends EmailDto {
  @IsString({ message: '密码应为字符串。' })
  @Length(1, 128, { message: '请输入有效密码。' })
  password!: string;
}
