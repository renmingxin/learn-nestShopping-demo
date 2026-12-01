/** 订单抽屉显示当前账号的购买历史，详情只在用户选择时读取。 */
import { Alert, Button, Drawer, Empty, Popconfirm, Spin, Tag } from 'antd';
import { useEffect, useState } from 'react';
import type { Order, OrderStatus, OrderSummary } from '@shop/contracts';
import { apiRequest, getErrorMessage } from '../../shared/api/client';
import { money } from '../../shared/utils/money';

const stateText: Record<OrderStatus, { text: string; color: string }> = {
  PENDING_PAYMENT: { text: '待支付', color: 'gold' },
  PAID: { text: '已支付', color: 'green' },
  CANCELLED: { text: '已取消', color: 'default' },
};
const dateTime = new Intl.DateTimeFormat('zh-CN', {
  dateStyle: 'medium',
  timeStyle: 'short',
});

/** 同一个状态映射用于历史列表和详情，避免两处显示不一致。 */
function OrderState({ status }: { status: OrderStatus }) {
  return <Tag color={stateText[status].color}>{stateText[status].text}</Tag>;
}

interface Props {
  userId: string;
  onClose: () => void;
}

/** 每次打开从当前账号加载订单，关闭后丢弃该次读取。 */
export default function OrdersDrawer({ userId, onClose }: Props) {
  const [list, setList] = useState<OrderSummary[]>([]);
  const [selected, setSelected] = useState<Order>();
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;

    /** 抽屉关闭时取消读取，避免将旧账号的列表写回界面。 */
    async function loadOrders() {
      try {
        const orders = await apiRequest<OrderSummary[]>('/orders', {
          userId,
          signal,
        });
        if (!signal.aborted) setList(orders);
      } catch (cause) {
        if (!signal.aborted) setError(getErrorMessage(cause));
      } finally {
        if (!signal.aborted) setLoading(false);
      }
    }

    void loadOrders();
    return () => controller.abort();
  }, [userId]);

  /** 复用请求状态，收到服务端确认后才改变显示的订单状态。 */
  async function requestOrder(path: string, method: 'GET' | 'POST' = 'GET') {
    setError('');
    setBusy(true);
    try {
      const order = await apiRequest<Order>(path, { userId, method });
      setSelected(order);
      setList((rows) =>
        rows.map((entry) =>
          entry.id === order.id ? { ...entry, status: order.status } : entry,
        ),
      );
    } catch (cause) {
      setError(getErrorMessage(cause));
    } finally {
      setBusy(false);
    }
  }

  /** 从详情返回列表时清理该条订单的错误。 */
  function backToList() {
    setSelected(undefined);
    setError('');
  }

  return (
    <Drawer
      open
      title={selected ? '订单详情' : '我的订单'}
      onClose={onClose}
      size={540}
    >
      {error && (
        <Alert className="form-alert" type="error" title={error} showIcon />
      )}
      <Spin spinning={loading}>
        {selected ? (
          <section className="order-detail">
            <Button onClick={backToList} disabled={busy}>
              返回订单列表
            </Button>
            <div className="card-footer">
              <OrderState status={selected.status} />
              <strong>{money(selected.totalCents)}</strong>
            </div>
            <dl>
              <dt>订单编号</dt>
              <dd>{selected.id}</dd>
              <dt>收件信息</dt>
              <dd>
                {selected.recipient} · {selected.phone} · {selected.address}
              </dd>
              <dt>下单时间</dt>
              <dd>{dateTime.format(new Date(selected.createdAt))}</dd>
              {selected.paidAt && (
                <>
                  <dt>模拟支付时间</dt>
                  <dd>{dateTime.format(new Date(selected.paidAt))}</dd>
                </>
              )}
            </dl>
            <ul className="cart-list">
              {selected.items.map((item) => (
                <li className="cart-line card-footer" key={item.productId}>
                  <span>
                    {item.productName} × {item.quantity}
                  </span>
                  <span>{money(item.priceCents * item.quantity)}</span>
                </li>
              ))}
            </ul>
            {selected.status === 'PENDING_PAYMENT' && (
              <div className="form-actions">
                <Popconfirm
                  title="取消这个订单？"
                  description="系统会归还该订单占用的库存。"
                  okText="确认取消"
                  cancelText="返回"
                  onConfirm={() =>
                    requestOrder('/orders/' + selected.id + '/cancel', 'POST')
                  }
                >
                  <Button danger disabled={busy}>
                    取消订单
                  </Button>
                </Popconfirm>
                <Button
                  type="primary"
                  loading={busy}
                  onClick={() =>
                    void requestOrder('/orders/' + selected.id + '/pay', 'POST')
                  }
                >
                  模拟支付
                </Button>
              </div>
            )}
          </section>
        ) : (
          <>
            <ul className="cart-list">
              {list.map((order) => (
                <li className="cart-line" key={order.id}>
                  <div className="card-footer">
                    <OrderState status={order.status} />
                    <strong>{money(order.totalCents)}</strong>
                  </div>
                  <div className="card-footer">
                    <span>{dateTime.format(new Date(order.createdAt))}</span>
                    <Button
                      disabled={busy}
                      onClick={() => void requestOrder('/orders/' + order.id)}
                    >
                      查看订单
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
            {!loading && !list.length && !error && (
              <Empty description="还没有订单" />
            )}
          </>
        )}
      </Spin>
    </Drawer>
  );
}
