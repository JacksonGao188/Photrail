import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import path from "node:path";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  envDir: path.resolve(__dirname, "../../"),
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "src"),
    },
  },
  server: {
    port: 5173,
    strictPort: true,
    // 未配置 VITE_API_URL 时走同源代理，开发环境更省心
    proxy: {
      // ws: true 让聊天 WebSocket 也能通过开发代理
      "/api": { target: "http://localhost:8080", changeOrigin: true, ws: true },
      "/uploads": { target: "http://localhost:8080", changeOrigin: true },
    },
  },
});
