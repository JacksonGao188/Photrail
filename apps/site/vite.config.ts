import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// 相对基路径：构建产物可直接部署到 GitHub Pages 的 /Photrail/ 子路径，也方便本地预览
export default defineConfig({
  base: "./",
  plugins: [react()],
  server: {
    port: 5174,
  },
});
