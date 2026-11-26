/** 应用壳负责品牌导航与页面容器，商品查询交给 Catalog。 */
import { Catalog } from './Catalog';

/** 页头和主内容使用语义元素，让键盘和读屏用户能快速定位。 */
export function App() {
  return (
    <>
      <header className="site-header">
        <div className="header-inner">
          <a className="brand" href="/" aria-label="拾物商店首页">
            <span className="brand-mark" aria-hidden="true">拾</span> 拾物商店
          </a>
          <nav aria-label="主导航"><a href="#products">商品目录</a></nav>
        </div>
      </header>
      <main className="shell"><Catalog /></main>
    </>
  );
}
