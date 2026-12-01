/** 应用壳根据服务端确认的用户身份展示购物车、订单和管理入口。 */
import { Alert, Button } from 'antd';
import { lazy, Suspense, useState } from 'react';
import type { PublicUser } from '@shop/contracts';
import { useSession } from '../features/auth/useSession';
import { Catalog } from '../features/catalog/Catalog';
import { useCatalog } from '../features/catalog/useCatalog';
import { ShoppingCart } from '../features/cart/ShoppingCart';
// 把账号和订单面板按需加载，首屏优先构建公开目录。
const AuthDialog = lazy(() => import('../features/auth/AuthDialog'));
const OrdersDrawer = lazy(() => import('../features/orders/OrdersDrawer'));
const AdminDrawer = lazy(() => import('../features/admin/AdminDrawer'));

/** 组合业务区域，协调登录、购物车和订单之间的界面切换。 */
export function App() {
  const {
    revision: catalogRevision,
    refresh: refreshCatalog,
    ...catalogProps
  } = useCatalog();
  const {
    user,
    checkingSession,
    signingOut,
    sessionError,
    acceptUser,
    signOut,
  } = useSession();
  const [authOpen, setAuthOpen] = useState(false);
  const [ordersOpen, setOrdersOpen] = useState(false);
  const [adminOpen, setAdminOpen] = useState(false);

  /** 认证接口成功后更新公开资料和弹窗状态。 */
  function completeAuth(next: PublicUser) {
    acceptUser(next);
    setAuthOpen(false);
  }

  /** 退出成功后关闭与当前账号相关的订单和商品管理面板。 */
  async function logout() {
    if (await signOut()) {
      setOrdersOpen(false);
      setAdminOpen(false);
    }
  }

  /** 会话检查完成后才显示登录弹窗，避免刷新时误提示已登录的用户。 */
  function openAuth() {
    if (!checkingSession) setAuthOpen(true);
  }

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
            onCatalogChange={refreshCatalog}
          />
        )}
      </Suspense>
    </>
  );
}
