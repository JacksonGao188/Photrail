import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// 站点部署在 GitHub Pages 的 /Photrail/ 子路径下。
// 使用绝对基路径，保证 /en/ 二级页面也能正确加载 /Photrail/assets/* 资源。
export default defineConfig({
  base: "/Photrail/",
  plugins: [react()],
  server: {
    port: 5174,
  },
});
