/**
 * 刷新接口的请求体结构。ValidationPipe 使用这里的装饰器执行运行时校验。
 * 浏览器不需要在请求体放令牌；终端练习时可提交 { refreshToken: '...' }。
 */
import { IsOptional, IsString, MaxLength } from 'class-validator';

/** 字段校验只检查输入形状；签名、到期时间和用途由 AuthService.refresh 验证。 */
export class RefreshTokenDto {
  /**
   * Cookie 模式允许省略此字段，因此使用 IsOptional。
   * 一旦提供，就应为字符串且不超过 2048 字符，避免接收无意义的超长令牌输入。
   * 省略字段不等于允许匿名刷新：Controller 仍须取到有效 Cookie 或请求体凭证。
   */
  @IsOptional()
  @IsString({ message: '刷新令牌应为字符串。' })
  @MaxLength(2048, { message: '刷新令牌过长。' })
  refreshToken?: string;
}
