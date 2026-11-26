/** 阶段 0 用一个按钮演示浏览器如何获取 NestJS 返回的 JSON。 */
import { Alert, Button, Card, Typography } from 'antd';
import { useState } from 'react';
import type { Health } from '@shop/contracts';

/** 把请求结果交给组件状态，让页面表达等待、成功和失败三种结果。 */
export function App() {
  const [health, setHealth] = useState<Health>();
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);

  /** 点击时才发送请求，便于在开发者工具里观察这一条网络记录。 */
  async function checkHealth() {
    setPending(true);
    setError('');
    setHealth(undefined);
    try {
      const response = await fetch('/api/health');
      if (!response.ok) throw new Error('请求失败，请检查 NestJS 是否已启动。');
      setHealth((await response.json()) as Health);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '无法连接后端。');
    } finally {
      setPending(false);
    }
  }

  return (
    <main className="shell">
      <Typography.Title>拾物商店</Typography.Title>
      <Card className="health-card" title="前后端连通检查">
        <Button onClick={checkHealth} loading={pending} type="primary">
          检查后端连接
        </Button>
        {health && <Alert title={health.service + ' 运行中'} type="success" showIcon />}
        {error && <Alert title={error} type="error" showIcon />}
      </Card>
    </main>
  );
}
