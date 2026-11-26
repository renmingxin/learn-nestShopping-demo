/** 封装购物车 API 和同步状态，页面与抽屉共享同一份服务端结果。 */
import { useEffect, useState } from 'react';
import type { Cart } from '@shop/contracts';
import { apiRequest } from './api';

/** 登录态变化时取消旧读取请求，并重新读取新用户的购物车。 */
export function useCart(accessToken: string) {
  const [data, setData] = useState<Cart>();
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    void apiRequest<Cart>('/cart', { accessToken, signal: controller.signal })
      .then(setData)
      .catch((cause: Error) => {
        if (!controller.signal.aborted) setError(cause.message);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [accessToken]);

  /** 以 API 返回的快照更新页面，库存检查失败时保留原数量。 */
  async function changeItem(productId: string, quantity?: number) {
    setBusy(true);
    setError('');
    try {
      setData(await apiRequest<Cart>('/cart/items/' + productId, {
        accessToken,
        method: quantity === undefined ? 'DELETE' : 'PUT',
        body: quantity === undefined ? undefined : JSON.stringify({ quantity }),
      }));
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setBusy(false);
    }
  }

  /** 结账成功后读取服务端购物车，刷新不改变已经创建的订单。 */
  async function refresh() {
    setLoading(true);
    setError('');
    try {
      setData(await apiRequest<Cart>('/cart', { accessToken }));
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setLoading(false);
    }
  }

  return { data, error, loading, busy, changeItem, refresh };
}
