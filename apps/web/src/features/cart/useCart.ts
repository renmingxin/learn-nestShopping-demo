/** 封装购物车 API 和同步状态，页面与抽屉共享同一份服务端结果。 */
import { useEffect, useState } from 'react';
import type { Cart } from '@shop/contracts';
import { apiRequest, getErrorMessage } from '../../shared/api/client';

/** 登录态变化时取消旧读取请求，并重新读取新用户的购物车。 */
export function useCart(userId: string) {
  const [data, setData] = useState<Cart>();
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;

    /** 只处理当前账号的购物车结果，卸载时取消请求。 */
    async function loadCart() {
      try {
        const cart = await apiRequest<Cart>('/cart', { userId, signal });
        if (!signal.aborted) setData(cart);
      } catch (error) {
        if (!signal.aborted) setError(getErrorMessage(error));
      } finally {
        if (!signal.aborted) setLoading(false);
      }
    }

    void loadCart();
    return () => controller.abort();
  }, [userId]);

  /** 以 API 返回的快照更新页面，库存检查失败时保留原数量。 */
  async function changeItem(productId: string, quantity?: number) {
    setBusy(true);
    setError('');
    try {
      const removing = quantity === undefined;
      const cart = await apiRequest<Cart>('/cart/items/' + productId, {
        userId,
        method: removing ? 'DELETE' : 'PUT',
        json: removing ? undefined : { quantity },
      });
      setData(cart);
    } catch (cause) {
      setError(getErrorMessage(cause));
    } finally {
      setBusy(false);
    }
  }

  /** 结账成功后读取服务端购物车，刷新不改变已经创建的订单。 */
  async function refresh() {
    setLoading(true);
    setError('');
    try {
      const cart = await apiRequest<Cart>('/cart', { userId });
      setData(cart);
    } catch (cause) {
      setError(getErrorMessage(cause));
    } finally {
      setLoading(false);
    }
  }

  return { data, error, loading, busy, changeItem, refresh };
}
