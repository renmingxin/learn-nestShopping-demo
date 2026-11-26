/** 登录后的购物车组件提供入口、抽屉与可键盘操作的数量控件。 */
import { Alert, Button, Drawer, Empty, Spin, Tag } from 'antd';
import { useState, type ReactNode } from 'react';
import type { Cart, Product } from '@shop/contracts';
import { money } from './money';
import { useCart } from './useCart';

interface Props {
  accessToken: string;
  children: (add: (product: Product) => void) => ReactNode;
}

/** 把目录排版交给子组件，同时让目录详情和抽屉共同操作一份购物车。 */
export function ShoppingCart({ accessToken, children }: Props) {
  const cart = useCart(accessToken);
  const [open, setOpen] = useState(false);

  /** 详情页的「加入」映射到新绝对数量，写请求串行地出现在界面上。 */
  function add(product: Product) {
    setOpen(true);
    if (!cart.data || cart.busy) return;
    const existing = cart.data.items.find((item) => item.productId === product.id);
    void cart.changeItem(product.id, (existing?.quantity ?? 0) + 1);
  }

  const count = cart.data?.items.reduce((total, item) => total + item.quantity, 0) ?? 0;

  return (
    <>
      <div className="shop-tools">
        <Button type="primary" onClick={() => setOpen(true)}>购物车（{count}）</Button>
      </div>
      {children(add)}
      <Drawer title="购物车" open={open} onClose={() => setOpen(false)} size={480}
        footer={<div className="card-footer"><span>商品小计</span><strong>{money(cart.data?.totalCents ?? 0)}</strong></div>}>
        {cart.error && <Alert type="error" title={cart.error} showIcon />}
        <Spin spinning={cart.loading}>
          <CartItems data={cart.data} busy={cart.busy} onChange={cart.changeItem} />
        </Spin>
      </Drawer>
    </>
  );
}

interface CartItemsProps {
  data?: Cart;
  busy: boolean;
  onChange: (id: string, quantity?: number) => Promise<void>;
}

/** 保留不可购买的条目供用户移除，并给数量按钮提供清楚的读屏名称。 */
function CartItems({ data, busy, onChange }: CartItemsProps) {
  if (!data?.items.length) return <Empty description="购物车还没有商品" />;
  return (
    <ul className="cart-list">
      {data.items.map((item) => (
        <li key={item.productId} className="cart-line">
          <div className="card-footer">
            <strong>{item.name}</strong>
            <span>{money(item.priceCents * item.quantity)}</span>
          </div>
          {(!item.active || item.stock < item.quantity) &&
            <Tag color="warning">{item.active ? '可购数量 ' + item.stock + ' 件' : '已下架'}</Tag>}
          <div className="cart-actions">
            <Button size="small" aria-label={'减少' + item.name + '数量'}
              disabled={busy || !item.active || item.quantity <= 1 || item.stock === 0}
              onClick={() => void onChange(item.productId, Math.min(item.quantity - 1, item.stock))}>−</Button>
            <span>{item.quantity} 件</span>
            <Button size="small" aria-label={'增加' + item.name + '数量'}
              disabled={busy || !item.active || item.quantity >= Math.min(99, item.stock)}
              onClick={() => void onChange(item.productId, item.quantity + 1)}>＋</Button>
            <Button size="small" type="link" danger disabled={busy} onClick={() => void onChange(item.productId)}>
              移除
            </Button>
          </div>
        </li>
      ))}
    </ul>
  );
}
