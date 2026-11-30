/** 应用壳根据服务端确认的用户身份展示购物车、订单和管理入口。 */
import { Alert, Button } from 'antd';
import { lazy, Suspense, useEffect, useState } from 'react';
import type { Product, PublicUser } from '@shop/contracts';
import { apiRequest, ApiError } from './api';
import { Catalog } from './Catalog';
import { ShoppingCart } from './ShoppingCart';
// 把账号和订单面板按需加载，首屏优先构建公开目录。
const AuthDialog = lazy(() => import('./AuthDialog'));
const OrdersDrawer = lazy(() => import('./OrdersDrawer'));
const AdminDrawer = lazy(() => import('./AdminDrawer'));

/** 记录结果属于哪次目录刷新，管理端更新商品后可丢弃旧结果。 */
interface CatalogResult {
  revision: number;
  products: Product[];
  error?: string;
}

/** 页面刷新会重建 React 状态，因此首次挂载时通过 /auth/me 恢复用户资料。 */
export function App() {
  const [user, setUser] = useState<PublicUser>();
  const [checkingSession, setCheckingSession] = useState(true);
  const [signingOut, setSigningOut] = useState(false);
  const [sessionError, setSessionError] = useState('');
  const [authOpen, setAuthOpen] = useState(false);
  const [ordersOpen, setOrdersOpen] = useState(false);
  const [adminOpen, setAdminOpen] = useState(false);
  const [catalogRevision, setCatalogRevision] = useState(0);
  const [catalogResult, setCatalogResult] = useState<CatalogResult>();

  useEffect(() => {
    // 商品列表与会话并行加载。登录态变化时两种目录视图共用请求结果。
    const controller = new AbortController();
    void apiRequest<Product[]>('/products', { signal: controller.signal })
      .then((products) => {
        if (!controller.signal.aborted) {
          setCatalogResult({ revision: catalogRevision, products });
        }
      })
      .catch((cause: unknown) => {
        if (controller.signal.aborted) return;
        setCatalogResult({
          revision: catalogRevision,
          products: [],
          error: cause instanceof Error ? cause.message : '暂时无法加载商品。',
        });
      });
    return () => controller.abort();
  }, [catalogRevision]);

  useEffect(() => {
    // 组件卸载和开发模式重复挂载时，取消旧请求以避免写回旧状态。
    const controller = new AbortController();
    void apiRequest<PublicUser>('/auth/me', { signal: controller.signal })
      .then((currentUser) => {
        if (!controller.signal.aborted) setUser(currentUser);
      })
      .catch((error: unknown) => {
        if (
          controller.signal.aborted ||
          (error instanceof ApiError && error.status === 401)
        )
          return;
        setSessionError('暂时无法确认登录状态，请稍后刷新。');
      })
      .finally(() => {
        if (!controller.signal.aborted) setCheckingSession(false);
      });
    return () => controller.abort();
  }, []);

  /** 认证接口成功后更新公开资料和弹窗状态。 */
  function completeAuth(next: PublicUser) {
    setUser(next);
    setSessionError('');
    setAuthOpen(false);
  }

  /** 先等服务端清除 Cookie，再清理页面上与账号绑定的状态。 */
  async function logout() {
    setSigningOut(true);
    setSessionError('');
    try {
      await apiRequest('/auth/logout', { method: 'POST' });
      setOrdersOpen(false);
      setAdminOpen(false);
      setUser(undefined);
    } catch {
      setSessionError('退出失败，请重试。');
    } finally {
      setSigningOut(false);
    }
  }

  /** 会话检查完成后才显示登录弹窗，避免刷新时误提示已登录的用户。 */
  function openAuth() {
    if (!checkingSession) setAuthOpen(true);
  }

  const catalog =
    catalogResult?.revision === catalogRevision ? catalogResult : undefined;
  const catalogProps = {
    products: catalog?.products ?? [],
    loadError: catalog?.error,
    loading: !catalog,
  };

  return (
    <>
      <header id="top" className="site-header">
        <div className="header-inner">
          <a className="brand" href="#top" aria-label="拾物商店首页">
            <span className="brand-mark" aria-hidden="true">
              拾
            </span>{' '}
            拾物商店
          </a>
          <nav aria-label="主导航" className="nav-actions">
            <a href="#products">商品目录</a>
            {user ? (
              <>
                <span className="account-email">{user.email}</span>
                <Button onClick={() => setOrdersOpen(true)}>我的订单</Button>
                {user.role === 'ADMIN' && (
                  <Button onClick={() => setAdminOpen(true)}>商品管理</Button>
                )}
                <Button loading={signingOut} onClick={logout}>
                  退出
                </Button>
              </>
            ) : (
              <Button
                type="primary"
                loading={checkingSession}
                onClick={openAuth}
              >
                登录 / 注册
              </Button>
            )}
          </nav>
        </div>
      </header>
      <main className="shell">
        {sessionError && (
          <Alert
            className="form-alert"
            type="error"
            title={sessionError}
            showIcon
          />
        )}
        {user ? (
          <ShoppingCart
            key={user.id}
            userId={user.id}
            onShowOrders={() => setOrdersOpen(true)}
          >
            {(add) => (
              <Catalog key={catalogRevision} {...catalogProps} onAdd={add} />
            )}
          </ShoppingCart>
        ) : (
          <Catalog key={catalogRevision} {...catalogProps} onAdd={openAuth} />
        )}
      </main>
      <Suspense
        fallback={
          <span role="status" className="panel-loading">
            正在打开…
          </span>
        }
      >
        {authOpen && (
          <AuthDialog
            onComplete={completeAuth}
            onClose={() => setAuthOpen(false)}
          />
        )}
        {user && ordersOpen && (
          <OrdersDrawer userId={user.id} onClose={() => setOrdersOpen(false)} />
        )}
        {user?.role === 'ADMIN' && adminOpen && (
          <AdminDrawer
            userId={user.id}
            onClose={() => setAdminOpen(false)}
            onCatalogChange={() => setCatalogRevision((value) => value + 1)}
          />
        )}
      </Suspense>
    </>
  );
}
