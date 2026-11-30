import react from "@vitejs/plugin-react";
import path from "node:path";
import { defineConfig } from "vitest/config";

// 与 vite.config.ts 保持同一套别名与插件，vitest 复用 web 应用的解析规则；
// 测试跑在 jsdom（Watermark 渲染的是真实 DOM 结构）。
export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "src"),
    },
  },
  test: {
    environment: "jsdom",
    include: ["src/**/*.test.{ts,tsx}"],
    globals: true,
  },
});
