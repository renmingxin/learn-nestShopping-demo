/** 购物车写入采用绝对数量，使网络重试能重复提交同一个 PUT。 */
import { IsInt, Max, Min } from 'class-validator';

export class SetQuantityDto {
  @IsInt({ message: '数量应为整数。' })
  @Min(1, { message: '数量至少是 1。' })
  @Max(99, { message: '单种商品最多 99 件。' })
  quantity!: number;
}
