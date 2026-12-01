/** 登录后的购物车组件提供入口、抽屉与可键盘操作的数量控件。 */
import { Alert, Button, Drawer, Empty, Spin, Tag } from 'antd';
import { useState, type ReactNode } from 'react';
import type { Cart, Order, Product } from '@shop/contracts';
import { CheckoutForm } from './CheckoutForm';
import { money } from '../../shared/utils/money';
import { useCart } from './useCart';

interface Props {
  userId: string;
  onShowOrders: () => void;
  children: (add: (product: Product) => void) => ReactNode;
}

/** 把目录排版交给子组件，同时让目录详情和抽屉共同操作一份购物车。 */
export function ShoppingCart({ userId, children, onShowOrders }: Props) {
  const cart = useCart(userId);
  const [open, setOpen] = useState(false);
  const [checkingOut, setCheckingOut] = useState(false);
  const [order, setOrder] = useState<Order>();

  /** 从目录或入口打开购物车时重置上一次提交成功的提示。 */
  function openCart() {
    setOrder(undefined);
    setOpen(true);
  }

  /** 确认订单响应后显示准确金额并刷新购物车。 */
  function orderCreated(created: Order) {
    setCheckingOut(false);
    setOrder(created);
    void cart.refresh();
  }

  /** 详情页的「加入」映射到新绝对数量，写请求串行地出现在界面上。 */
  function add(product: Product) {
    openCart();
    if (!cart.data || cart.busy || cart.loading) return;
    const existing = cart.data.items.find(
      (item) => item.productId === product.id,
    );
    void cart.changeItem(product.id, (existing?.quantity ?? 0) + 1);
  }

  /** 下单成功后先关闭结账抽屉，再让应用壳显示订单。 */
  function showOrders() {
    setOpen(false);
    onShowOrders();
  }

  const items = cart.data?.items ?? [];
  const showingItems = !checkingOut && !order;
  const totalCents = cart.data?.totalCents ?? 0;
  const canCheckout =
    items.length > 0 &&
    items.every((item) => item.active && item.stock >= item.quantity);
  const count = items.reduce((total, item) => total + item.quantity, 0);

  return (
    <>
      <div className="shop-tools">
        <Button type="primary" onClick={openCart}>
          购物车（{count}）
        </Button>
      </div>
      {children(add)}
      <Drawer
        title={checkingOut ? '填写收货信息' : '购物车'}
        open={open}
        onClose={() => setOpen(false)}
        size={480}
        footer={
          showingItems && (
            <div className="card-footer">
              <span>
                商品小计 <strong>{money(totalCents)}</strong>
              </span>
              <Button
                type="primary"
                disabled={!canCheckout || cart.busy || cart.loading}
                onClick={() => setCheckingOut(true)}
              >
                去结账
              </Button>
            </div>
          )
        }
      >
        {cart.error && <Alert type="error" title={cart.error} showIcon />}
        {order && (
          <>
            <Alert
              type="success"
              showIcon
              title="订单已创建"
              description={
                '订单号 ' + order.id + '，待支付 ' + money(order.totalCents)
              }
            />
            <Button type="primary" className="add-product" onClick={showOrders}>
              查看我的订单
            </Button>
          </>
        )}
        {checkingOut && !order && (
          <CheckoutForm
            userId={userId}
            estimate={totalCents}
            onOrdered={orderCreated}
            onBack={() => setCheckingOut(false)}
          />
        )}
        {showingItems && (
          <Spin spinning={cart.loading}>
            <CartItems
              data={cart.data}
              busy={cart.busy}
              onChange={cart.changeItem}
            />
          </Spin>
        )}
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
          {(!item.active || item.stock < item.quantity) && (
            <Tag color="warning">
              {item.active ? '可购数量 ' + item.stock + ' 件' : '已下架'}
            </Tag>
          )}
          <div className="cart-actions">
            <Button
              size="small"
              aria-label={'减少' + item.name + '数量'}
              disabled={
                busy || !item.active || item.quantity <= 1 || item.stock === 0
              }
              onClick={() =>
                void onChange(
                  item.productId,
                  Math.min(item.quantity - 1, item.stock),
                )
              }
            >
              −
            </Button>
            <span>{item.quantity} 件</span>
            <Button
              size="small"
              aria-label={'增加' + item.name + '数量'}
              disabled={
                busy ||
                !item.active ||
                item.quantity >= Math.min(99, item.stock)
              }
              onClick={() => void onChange(item.productId, item.quantity + 1)}
            >
              ＋
            </Button>
            <Button
              size="small"
              type="link"
              danger
              disabled={busy}
              onClick={() => void onChange(item.productId)}
            >
              移除
            </Button>
          </div>
        </li>
      ))}
    </ul>
  );
}
