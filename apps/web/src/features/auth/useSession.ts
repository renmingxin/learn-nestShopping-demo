/**
 * 页面登录状态 Hook：首次挂载恢复用户资料，登录后接收资料，退出后清空资料。
 * user 是 React 内存状态，刷新页面会消失；浏览器 Cookie 和服务端 Redis 会话继续保留。
 * 因此刷新后调用 /auth/me 恢复 user，令牌过期时由 shared/api/client.ts 自动续期。
 */
import type { PublicUser } from '@shop/contracts';
import { useEffect, useState } from 'react';
import { ApiError, apiRequest } from '../../shared/api/client';

/** 给应用壳提供状态和操作，组件不需要自己维护 JWT 或使用 localStorage 保存凭证。 */
export function useSession() {
  // undefined 表示当前还没有已确认的用户；是否仍在检查由 checkingSession 单独表示。
  const [user, setUser] = useState<PublicUser>();
  // 检查完成前先显示恢复状态，避免已登录用户刷新时短暂看到错误的访客界面。
  const [checkingSession, setCheckingSession] = useState(true);
  // 退出中禁用相关入口，避免用户连续点击重复提交退出请求。
  const [signingOut, setSigningOut] = useState(false);
  // 服务异常与正常访客分开显示，避免把网络故障直接当成“未登录”。
  const [sessionError, setSessionError] = useState('');

  useEffect(() => {
    // 组件挂载后与服务端同步；空依赖数组避免每次 setUser/render 都再次恢复会话。
    // 卸载时取消旧请求，开发环境 StrictMode 的额外挂载检查也会执行这一清理。
    const controller = new AbortController();
    const { signal } = controller;

    /**
     * apiRequest 内部会先尝试处理 401 续期；这里拿到的是续期后的结果或最终错误。
     * 最终 401 视为正常访客，其他错误提示“暂时无法确认”，不凭空建立登录状态。
     */
    async function restoreSession() {
      try {
        const currentUser = await apiRequest<PublicUser>('/auth/me', {
          signal,
        });
        // 即使网络响应已经回来，也再次检查是否卸载，避免旧结果覆盖当前页面状态。
        if (!signal.aborted) setUser(currentUser);
      } catch (error) {
        if (signal.aborted) return;
        if (error instanceof ApiError && error.status === 401) return;
        setSessionError('暂时无法确认登录状态，请稍后刷新。');
      } finally {
        // 成功、访客或服务失败都结束检查；已卸载的那次恢复不再写状态。
        if (!signal.aborted) setCheckingSession(false);
      }
    }

    // useEffect 回调不能返回 Promise，异步工作由内层函数执行，错误在函数内处理。
    void restoreSession();
    return () => controller.abort();
  }, []);

  /**
   * 登录/注册接口成功后调用，只保存服务端返回的公开资料。
   * Cookie 已随登录响应保存，不需要此处再请求 /auth/me 或写入令牌存储。
   */
  function acceptUser(next: PublicUser) {
    setUser(next);
    setSessionError('');
  }

  /**
   * 等服务器撤销 Redis 会话并清除 Cookie 后，再清空页面用户。
   * 返回 boolean 供页面决定是否关闭购物车等面板；失败时保留用户，允许再次尝试退出。
   */
  async function signOut() {
    setSigningOut(true);
    setSessionError('');
    try {
      await apiRequest('/auth/logout', { method: 'POST' });
      // 先等待服务端成功，避免页面已经显示退出，服务端会话却仍有效。
      setUser(undefined);
      return true;
    } catch {
      setSessionError('退出失败，请重试。');
      return false;
    } finally {
      setSigningOut(false);
    }
  }

  // 状态用于渲染，操作函数用于事件回调；JWT 的保存和续期不暴露给 UI 组件。
  return {
    user,
    checkingSession,
    signingOut,
    sessionError,
    acceptUser,
    signOut,
  };
}
