/** 应用壳保管内存中的访问令牌，并让当前身份决定可见操作。 */
import { Button } from 'antd';
import { useState } from 'react';
import type { AuthSession } from '@shop/contracts';
import { AuthDialog } from './AuthDialog';
import { Catalog } from './Catalog';
import { ShoppingCart } from './ShoppingCart';
import { OrdersDrawer } from './OrdersDrawer';

/** 令牌在当前页面生命周期内复用。刷新页面后重新登录。 */
export function App() {
  const [session, setSession] = useState<AuthSession>();
  const [authOpen, setAuthOpen] = useState(false);
  const [ordersOpen, setOrdersOpen] = useState(false);

  /** 同时更新会话和弹窗状态，确保成功反馈出现在页头。 */
  function completeAuth(next: AuthSession) {
    setSession(next);
    setAuthOpen(false);
  }

  /** 退出时一并关闭账号相关面板，下一次登录重新加载。 */
  function logout() {
    setOrdersOpen(false);
    setSession(undefined);
  }

  return (
    <>
      <header className="site-header">
        <div className="header-inner">
          <a className="brand" href="/" aria-label="拾物商店首页">
            <span className="brand-mark" aria-hidden="true">拾</span> 拾物商店
          </a>
          <nav aria-label="主导航" className="nav-actions">
            <a href="#products">商品目录</a>
            {session ? (
              <>
                <span className="account-email">{session.user.email}</span>
                <Button onClick={() => setOrdersOpen(true)}>我的订单</Button>
                <Button onClick={logout}>退出</Button>
              </>
            ) : <Button type="primary" onClick={() => setAuthOpen(true)}>登录 / 注册</Button>}
          </nav>
        </div>
      </header>
      <main className="shell">
        {session ? (
          <ShoppingCart key={session.accessToken} accessToken={session.accessToken}
            onShowOrders={() => setOrdersOpen(true)}>
            {(add) => <Catalog onAdd={add} />}
          </ShoppingCart>
        ) : <Catalog onAdd={() => setAuthOpen(true)} />}
      </main>
      {authOpen && <AuthDialog onComplete={completeAuth} onClose={() => setAuthOpen(false)} />}
      {session && ordersOpen && <OrdersDrawer accessToken={session.accessToken} onClose={() => setOrdersOpen(false)} />}
    </>
  );
}
