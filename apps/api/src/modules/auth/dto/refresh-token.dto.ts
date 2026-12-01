/** 网页从 Cookie 读取刷新令牌，终端可在 JSON 请求体中提交。 */
import { IsOptional, IsString, MaxLength } from 'class-validator';

export class RefreshTokenDto {
  @IsOptional()
  @IsString({ message: '刷新令牌应为字符串。' })
  @MaxLength(2048, { message: '刷新令牌过长。' })
  refreshToken?: string;
}
