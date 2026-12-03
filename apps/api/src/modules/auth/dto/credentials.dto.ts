/**
 * 注册和登录的输入校验规则，由 main.ts 中的全局 ValidationPipe 执行。
 * TypeScript 类型编译后会擦除，不能阻止 HTTP 客户端传入数字、空值或额外字段。
 * transform 先构造 DTO 并做规范化，class-validator 再根据装饰器检查输入。
 */
import { Transform } from 'class-transformer';
import { IsEmail, IsString, Length, Matches, MaxLength } from 'class-validator';
import { newPasswordPattern } from '../password.js';

/** 两种认证入口使用同一套邮箱规范化和校验。 */
class EmailDto {
  /**
   * 本项目按统一小写邮箱识别账号，并去掉两侧空白，再交给数据库唯一约束判断。
   * 先检查 typeof，避免数字等非法输入在 trim() 处抛运行时错误，应由校验器报参数错误。
   */
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().toLowerCase() : value,
  )
  @IsEmail({}, { message: '请输入有效的邮箱地址。' })
  @MaxLength(254, { message: '邮箱地址过长。' })
  email!: string;
}

/** 继承 EmailDto 的装饰器，注册时额外检查新密码规则。 */
export class RegisterDto extends EmailDto {
  /** 密码保持用户输入的原值；不做 trim/lowercase，以免悄悄改变真正的凭证。 */
  @IsString({ message: '密码应为字符串。' })
  @Matches(newPasswordPattern, { message: '注册密码必须恰好是 6 个字符。' })
  password!: string;
}

/** 登录只做必要的形状/长度校验，是否正确最终由 passwordHash 的验证结果决定。 */
export class LoginDto extends EmailDto {
  /** 允许既有账号的密码长度，避免调整注册规则后，历史密码还没核对就被 DTO 拒绝。 */
  @IsString({ message: '密码应为字符串。' })
  @Length(1, 128, { message: '请输入有效密码。' })
  password!: string;
}
