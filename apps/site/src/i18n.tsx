import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import { CONTENT } from "./content";
import type { Locale, SiteContent } from "./content";

export type { Locale };

const STORAGE_KEY = "photrail.site.locale";

function isLocale(value: unknown): value is Locale {
  return value === "zh-CN" || value === "en";
}

/** localStorage 里的值不可信；未设置时按浏览器语言决定中英文 */
function detectLocale(): Locale {
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (isLocale(saved)) return saved;
    if (saved === "zh" || saved === "zh-Hans") return "zh-CN";
    if (saved === "en-US" || saved === "en-GB") return "en";
  } catch {
    // 隐私模式下 localStorage 不可用时忽略
  }
  if (typeof navigator !== "undefined" && navigator.language) {
    return navigator.language.toLowerCase().startsWith("zh") ? "zh-CN" : "en";
  }
  return "zh-CN";
}

interface I18nContextValue {
  locale: Locale;
  setLocale: (locale: Locale) => void;
  content: SiteContent;
}

const I18nContext = createContext<I18nContextValue | null>(null);

export function I18nProvider({ children }: { children: ReactNode }) {
  const [locale, setLocaleState] = useState<Locale>(detectLocale);
  const content = CONTENT[locale];

  useEffect(() => {
    document.documentElement.lang = locale;
    document.title = content.meta.title;
    document
      .querySelector('meta[name="description"]')
      ?.setAttribute("content", content.meta.description);
  }, [locale, content]);

  const setLocale = useCallback((next: Locale) => {
    if (!isLocale(next)) return;
    setLocaleState(next);
    try {
      window.localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // 忽略存储失败
    }
  }, []);

  const value = useMemo(() => ({ locale, setLocale, content }), [locale, setLocale, content]);

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nContextValue {
  const context = useContext(I18nContext);
  if (!context) throw new Error("useI18n must be used within I18nProvider");
  return context;
}
