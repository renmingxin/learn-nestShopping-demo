/** 商品浏览页负责读取公开 API 并向用户展示查询结果。 */
import { Alert, Button, Card, Empty, Input, Modal, Select, Spin, Tag } from 'antd';
import { useEffect, useState } from 'react';
import type { Product } from '@shop/contracts';
import { apiRequest } from './api';
import { money } from './money';

const productPhotos: Record<string, number> = {
  'ceramic-mug': 0,
  'canvas-tote': 1,
  'linen-notebook': 2,
  'dome-lamp': 3,
  'stoneware-plate': 4,
  'travel-bottle': 5,
};

/** 种子商品共享一张摄影素材。图片旁已有品名，装饰图从无障碍树隐藏。 */
function ProductPhoto({ product }: { product: Product }) {
  const tile = productPhotos[product.slug];
  return <div aria-hidden="true" className={'product-photo tile-' + (tile ?? 'none')} />;
}

/** 目录页展示列表和详情，让两个 HTTP 请求都能在 Network 面板看到。 */
export function Catalog({ onAdd }: { onAdd: (product: Product) => void }) {
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [keyword, setKeyword] = useState('');
  const [category, setCategory] = useState('');
  const [selected, setSelected] = useState<Product>();
  const [opening, setOpening] = useState('');

  useEffect(() => {
    // 丢弃卸载后的请求，避免切换页面或开发期 StrictMode 重跑时回写旧数据。
    const controller = new AbortController();
    void apiRequest<Product[]>('/products', { signal: controller.signal })
      .then(setProducts)
      .catch((cause: Error) => {
        if (!controller.signal.aborted) setError(cause.message);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, []);

  /** 打开详情时读取当前价格和库存，处理列表展示后商品发生变化的情形。 */
  async function openProduct(slug: string) {
    setOpening(slug);
    setError('');
    try {
      setSelected(await apiRequest<Product>('/products/' + encodeURIComponent(slug)));
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setOpening('');
    }
  }

  /** 关闭详情后再打开下一步界面，避免两层弹窗竞争焦点。 */
  function addSelected(product: Product) {
    setSelected(undefined);
    onAdd(product);
  }

  const categories = [...new Set(products.map((product) => product.category))];
  const visible = products.filter((product) =>
    (!category || category === product.category) &&
    product.name.toLowerCase().includes(keyword.trim().toLowerCase()),
  );

  return (
    <>
      <section className="hero" aria-labelledby="store-title">
        <div>
          <h1 id="store-title">把日子过得<br />舒服一点。</h1>
          <p>挑选书桌、餐厨和出行常用的日常好物。</p>
          <Button type="primary" size="large" href="#products">浏览商品</Button>
        </div>
        <div className="hero-photo" aria-hidden="true" />
      </section>

      <section id="products" className="catalog" aria-labelledby="products-title">
        <div className="section-heading">
          <h2 id="products-title">商品目录</h2>
          <div className="filters">
            <Input aria-label="搜索商品" placeholder="搜索商品名称" value={keyword} allowClear
              onChange={(event) => setKeyword(event.target.value)} />
            <Select aria-label="商品分类" value={category} onChange={setCategory}
              options={[{ value: '', label: '全部分类' }, ...categories.map((item) => ({ value: item, label: item }))]} />
          </div>
        </div>
        {error && <Alert title={error} type="error" showIcon />}
        <Spin spinning={loading}>
          <div className="product-grid">
            {visible.map((product) => (
              <Card className="product-card" key={product.id} cover={<ProductPhoto product={product} />}>
                <Tag>{product.category}</Tag>
                <h3>{product.name}</h3>
                <div className="card-footer">
                  <strong>{money(product.priceCents)}</strong>
                  <Button disabled={Boolean(opening && opening !== product.slug)}
                    loading={opening === product.slug} onClick={() => void openProduct(product.slug)}>查看详情</Button>
                </div>
              </Card>
            ))}
          </div>
          {!loading && !error && visible.length === 0 && <Empty description="没有符合条件的商品" />}
        </Spin>
      </section>
      <Modal open={Boolean(selected)} title={selected?.name} onCancel={() => setSelected(undefined)} footer={null}>
        {selected && (
          <div className="detail">
            <ProductPhoto product={selected} />
            <p>{selected.description}</p>
            <div className="card-footer">
              <strong>{money(selected.priceCents)}</strong>
              <Tag>{selected.stock ? '库存 ' + selected.stock + ' 件' : '暂时售罄'}</Tag>
            </div>
            <Button type="primary" className="add-product" disabled={selected.stock === 0}
              onClick={() => addSelected(selected)}>加入购物车</Button>
          </div>
        )}
      </Modal>
    </>
  );
}
