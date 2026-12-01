/** 管理浏览器会话的恢复、登录和退出，供应用壳决定显示哪些入口。 */
import type { PublicUser } from '@shop/contracts';
import { useEffect, useState } from 'react';
import { ApiError, apiRequest } from '../../shared/api/client';

/** 恢复服务端确认的用户资料，退出时等待服务器清除 Cookie。 */
export function useSession() {
  const [user, setUser] = useState<PublicUser>();
  const [checkingSession, setCheckingSession] = useState(true);
  const [signingOut, setSigningOut] = useState(false);
  const [sessionError, setSessionError] = useState('');

  useEffect(() => {
    // 组件卸载和开发模式重复挂载时取消旧请求，避免旧结果写回页面。
    const controller = new AbortController();
    const { signal } = controller;

    /** 已登录时恢复用户资料，401 表示当前浏览器是访客。 */
    async function restoreSession() {
      try {
        const currentUser = await apiRequest<PublicUser>('/auth/me', {
          signal,
        });
        if (!signal.aborted) setUser(currentUser);
      } catch (error) {
        if (signal.aborted) return;
        if (error instanceof ApiError && error.status === 401) return;
        setSessionError('暂时无法确认登录状态，请稍后刷新。');
      } finally {
        if (!signal.aborted) setCheckingSession(false);
      }
    }

    void restoreSession();
    return () => controller.abort();
  }, []);

  /** 登录或注册接口已经确认身份，此处将返回的资料纳入页面状态。 */
  function acceptUser(next: PublicUser) {
    setUser(next);
    setSessionError('');
  }

  /** 返回退出结果，页面据此决定是否关闭与账号相关的面板。 */
  async function signOut() {
    setSigningOut(true);
    setSessionError('');
    try {
      await apiRequest('/auth/logout', { method: 'POST' });
      setUser(undefined);
      return true;
    } catch {
      setSessionError('退出失败，请重试。');
      return false;
    } finally {
      setSigningOut(false);
    }
  }

  return {
    user,
    checkingSession,
    signingOut,
    sessionError,
    acceptUser,
    signOut,
  };
}
