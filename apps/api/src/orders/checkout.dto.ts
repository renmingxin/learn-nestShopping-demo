/** 结账只接收交付信息和重试键，服务端从购物车重新定价。 */
import { Transform } from 'class-transformer';
import { IsString, IsUUID, Length, Matches } from 'class-validator';

/** 跨字段复用空白清理，同时让验证器决定其它类型是否合法。 */
function trim({ value }: { value: unknown }) {
  return typeof value === 'string' ? value.trim() : value;
}

export class CheckoutDto {
  @IsUUID('4', { message: '结账请求键必须为 UUID v4。' })
  requestId!: string;

  @Transform(trim)
  @IsString()
  @Length(2, 60, { message: '请输入 2 至 60 个字符的收件人姓名。' })
  recipient!: string;

  @Transform(trim)
  @IsString()
  @Length(7, 30)
  @Matches(/^(?=(?:\D*\d){7})\+?[\d ()-]+$/, { message: '请输入可联系的电话号码。' })
  phone!: string;

  @Transform(trim)
  @IsString()
  @Length(5, 250, { message: '请输入 5 至 250 个字符的收货地址。' })
  address!: string;
}
