/** 金额由 API 以整数分传输，只有展示时才格式化成人民币。 */
const yuan = new Intl.NumberFormat('zh-CN', { style: 'currency', currency: 'CNY' });

/** 集中格式化，保证商品、购物车和订单使用相同的展示格式。 */
export function money(cents: number) {
  return yuan.format(cents / 100);
}
