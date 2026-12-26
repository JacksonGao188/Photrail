import { createContext, useContext, useEffect, useMemo } from "react";
import type { ReactNode } from "react";
import { CONTENT } from "./content";
import type { Locale, SiteContent } from "./content";

export type { Locale };

interface I18nContextValue {
  locale: Locale;
  content: SiteContent;
}

const I18nContext = createContext<I18nContextValue | null>(null);

/**
 * 语言由页面 URL 决定（/ = 简体中文，/en/ = English），
 * 服务端预渲染与客户端水合使用同一 locale，避免内容闪烁与不一致。
 */
export function I18nProvider({
  locale,
  children,
}: {
  locale: Locale;
  children: ReactNode;
}) {
  const content = CONTENT[locale];

  useEffect(() => {
    document.documentElement.lang = locale;
    document.title = content.meta.title;
    document
      .querySelector('meta[name="description"]')
      ?.setAttribute("content", content.meta.description);
  }, [locale, content]);

  const value = useMemo(() => ({ locale, content }), [locale, content]);

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nContextValue {
  const context = useContext(I18nContext);
  if (!context) throw new Error("useI18n must be used within I18nProvider");
  return context;
}
