import { StrictMode } from "react";
import { createRoot, hydrateRoot } from "react-dom/client";
import { App } from "./App";
import { I18nProvider } from "./i18n";
import { ThemeProvider } from "./theme";
import type { Locale } from "./content";
import "./styles.css";

const container = document.getElementById("root")!;
const locale: Locale = document.documentElement.lang.toLowerCase().startsWith("en")
  ? "en"
  : "zh-CN";

const app = (
  <StrictMode>
    <I18nProvider locale={locale}>
      <ThemeProvider>
        <App />
      </ThemeProvider>
    </I18nProvider>
  </StrictMode>
);

// 生产构建是预渲染过的静态 HTML，走水合；本地开发时 root 为空，直接挂载
if (container.hasChildNodes()) {
  hydrateRoot(container, app);
} else {
  createRoot(container).render(app);
}
