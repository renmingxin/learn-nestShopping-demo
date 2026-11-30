/** 同源开发代理把 /api 的请求转发到 Nest。其他路径仍交给 Vite。 */
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react()],
  server: {
    host: '127.0.0.1',
    port: 5173,
    strictPort: true,
    // 保留浏览器请求的 Host，Nest 用它核对 Origin 并区分本机与容器会话。
    proxy: { '/api': { target: 'http://127.0.0.1:3000', changeOrigin: false } },
  },
});
