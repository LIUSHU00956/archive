import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { apiPlugin } from './server/apiPlugin'

export default defineConfig(({ mode }) => ({
  plugins: [react(), apiPlugin(mode)],
  server: {
    host: true,
    port: 5173,
    // 允许通过公网隧道域名访问（隧道域名每次随机，故放开校验）
    allowedHosts: true,
    hmr: { clientPort: 443 },
  },
}))
