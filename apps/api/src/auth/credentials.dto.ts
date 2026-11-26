/** DTO 保存运行时校验规则。TypeScript 类型在 HTTP 请求进来时已经擦除。 */
import { Transform } from 'class-transformer';
import { IsEmail, IsString, Length, MaxLength } from 'class-validator';

export class CredentialsDto {
  // 标准化发生在唯一约束前，使大小写和两侧空白使用同一个账号。
  @Transform(({ value }: { value: unknown }) => typeof value === 'string' ? value.trim().toLowerCase() : value)
  @IsEmail({}, { message: '请输入有效的邮箱地址。' })
  @MaxLength(254, { message: '邮箱地址过长。' })
  email!: string;

  @IsString({ message: '密码应为字符串。' })
  @Length(12, 128, { message: '请输入 12 至 128 个字符的密码。' })
  password!: string;
}
