/** 浏览器入口只处理 React 挂载与全站一致的 Ant Design 主题。 */
import { ConfigProvider } from 'antd';
import zhCN from 'antd/locale/zh_CN';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './app/App';
import './app/styles.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ConfigProvider
      locale={zhCN}
      theme={{ token: { colorPrimary: '#235649', borderRadius: 8, colorText: '#1d3029' } }}
    >
      <App />
    </ConfigProvider>
  </StrictMode>,
);
