import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
    // 同一 LAN 上のスマホ等からもアクセスできるよう全インターフェースに bind
    host: true,
    // Vite v5+ の Host ヘッダ検証で LAN IP アクセスがブロックされるのを回避。
    // 開発時のみ全ホスト許可（本番ビルドでは関係ない）。
    allowedHosts: true,
    // /api/* を Go backend に転送するリバースプロキシ。
    // これによりブラウザから見ると frontend と backend は同一 origin になり、
    // CORS の許可リスト管理や、LAN IP 変更時の .env 書き換えが不要になる。
    proxy: {
      "/api": {
        target: "http://localhost:8080",
        changeOrigin: true,
      },
    },
  },
})
