/** 在应用壳加载公开目录，使访客和登录视图共用同一份列表。 */
import type { Product } from '@shop/contracts';
import { useEffect, useState } from 'react';
import { apiRequest, getErrorMessage } from '../../shared/api/client';

/** 结果关联刷新序号。管理端更新商品后，页面只消费新一轮结果。 */
interface CatalogResult {
  revision: number;
  products: Product[];
  error?: string;
}

/** 首次打开和管理端更新时读取商品列表。 */
export function useCatalog() {
  const [revision, setRevision] = useState(0);
  const [result, setResult] = useState<CatalogResult>();

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;

    /** 旧请求取消后丢弃结果，由当前刷新序号决定页面使用哪份目录。 */
    async function loadProducts() {
      try {
        const products = await apiRequest<Product[]>('/products', { signal });
        if (!signal.aborted) setResult({ revision, products });
      } catch (error) {
        if (signal.aborted) return;
        setResult({
          revision,
          products: [],
          error: getErrorMessage(error, '暂时无法加载商品。'),
        });
      }
    }

    void loadProducts();
    return () => controller.abort();
  }, [revision]);

  /** 使当前列表过期，并发起一轮新的商品查询。 */
  function refresh() {
    setRevision((value) => value + 1);
  }

  const current = result?.revision === revision ? result : undefined;
  return {
    revision,
    refresh,
    products: current?.products ?? [],
    loadError: current?.error,
    loading: !current,
  };
}
