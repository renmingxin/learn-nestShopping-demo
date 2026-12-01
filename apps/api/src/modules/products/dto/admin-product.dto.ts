/** 管理端额外接收商品状态和库存调整，普通目录 API 始终只读。 */
import { Transform } from 'class-transformer';
import { IsBoolean, IsInt, IsString, Length, Matches, Max, Min, NotEquals } from 'class-validator';
import { trimText } from '../../../common/validation/trim-text.js';

export class ProductFieldsDto {
  @Transform(trimText)
  @IsString()
  @Length(2, 80)
  //！代表必填项，否则会报错。
  name!: string;

  @Transform(trimText)
  @IsString()
  @Length(2, 500)
  description!: string;

  @Transform(trimText)
  @IsString()
  @Length(1, 30)
  category!: string;

  @IsInt()
  @Min(1)
  @Max(1_000_000)
  priceCents!: number;

  @IsBoolean()
  active!: boolean;
}

export class CreateProductDto extends ProductFieldsDto {
  // 创建时确定 slug，后续编辑保持商品详情 URL 稳定。
  @Transform(trimText)
  @IsString()
  @Length(2, 80)
  @Matches(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, { message: '商品标识只支持小写字母、数字和短横线。' })
  slug!: string;

  @IsInt()
  @Min(0)
  @Max(1_000_000)
  stock!: number;
}

export class AdjustStockDto {
  // 读到的旧值用于比较，避免重复提交或覆盖并发扣减。
  @IsInt()
  @Min(0)
  @Max(2_147_483_647)
  expectedStock!: number;

  @IsInt()
  @Min(-1_000_000)
  @Max(1_000_000)
  @NotEquals(0, { message: '库存调整量不能为 0。' })
  delta!: number;
}
