import { StrictMode } from "react";
import { renderToString } from "react-dom/server";
import { App } from "./App";
import { I18nProvider } from "./i18n";
import { ThemeProvider } from "./theme";
import { CONTENT } from "./content";
import type { Locale } from "./content";

/** 构建期预渲染单个语言页面，供 scripts/prerender.mjs 注入静态 HTML */
export function render(locale: Locale): string {
  return renderToString(
    <StrictMode>
      <I18nProvider locale={locale}>
        <ThemeProvider>
          <App />
        </ThemeProvider>
      </I18nProvider>
    </StrictMode>,
  );
}

export { CONTENT };
