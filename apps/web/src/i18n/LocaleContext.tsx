import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import { MESSAGES, WATERMARK_TEMPLATES_EN, isLocale } from "./messages";
import type { Locale, MessageKey } from "./messages";

export type { Locale, MessageKey };
export { LOCALES, isLocale, WATERMARK_TEMPLATES_EN } from "./messages";

const STORAGE_KEY = "photrail.locale";

/** localStorage 里的值不可信，只接受已知 locale；非法值回落到简体中文 */
function readStoredLocale(): Locale {
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (isLocale(saved)) return saved;
    // 兼容常见的语言标签写法
    if (saved === "zh" || saved === "zh-CN" || saved === "zh-Hans") return "zh-CN";
    if (saved === "en-US" || saved === "en-GB") return "en";
  } catch {
    // 隐私模式下 localStorage 不可用时忽略
  }
  return "zh-CN";
}

interface LocaleContextValue {
  locale: Locale;
  setLocale: (locale: Locale) => void;
  /** 取文案并替换 {name} 占位符 */
  t: (key: MessageKey, vars?: Record<string, string | number>) => string;
}

/**
 * 非 React 环境（工具函数 / 非组件模块）读取当前语言：
 * 与 Provider 使用同一个 localStorage 键，默认简体中文。
 */
export function getStoredLocale(): Locale {
  return readStoredLocale();
}

/** 纯函数翻译：供 hooks 以外的模块按 locale 取文案 */
export function translate(
  locale: Locale,
  key: MessageKey,
  vars?: Record<string, string | number>,
): string {
  let text = MESSAGES[locale][key] ?? MESSAGES["zh-CN"][key] ?? key;
  if (vars) {
    for (const [name, value] of Object.entries(vars)) {
      text = text.replaceAll(`{${name}}`, String(value));
    }
  }
  return text;
}

const LocaleContext = createContext<LocaleContextValue | null>(null);

export function LocaleProvider({ children }: { children: ReactNode }) {
  const [locale, setLocaleState] = useState<Locale>(readStoredLocale);

  useEffect(() => {
    document.documentElement.lang = locale;
    document.title =
      locale === "en"
        ? "Photrail · Turn the roads you've walked into light on the map"
        : "影迹 Photrail · 把走过的路，变成地图上的光";
  }, [locale]);

  const setLocale = useCallback((next: Locale) => {
    if (!isLocale(next)) return;
    setLocaleState(next);
    try {
      window.localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // 忽略存储失败
    }
  }, []);

  const t = useCallback(
    (key: MessageKey, vars?: Record<string, string | number>) => translate(locale, key, vars),
    [locale],
  );

  const value = useMemo(() => ({ locale, setLocale, t }), [locale, setLocale, t]);

  return <LocaleContext.Provider value={value}>{children}</LocaleContext.Provider>;
}

export function useLocale(): LocaleContextValue {
  const context = useContext(LocaleContext);
  if (!context) throw new Error("useLocale must be used within LocaleProvider");
  return context;
}

/** 按当前语言取水印模版名称与说明：英文走内置映射，中文沿用后端 / shared 下发的文案 */
export function localizedWatermarkTemplate(
  template: { id: string; name: string; description: string },
  locale: Locale,
): { name: string; description: string } {
  if (locale === "en") {
    const localized = WATERMARK_TEMPLATES_EN[template.id];
    if (localized) return localized;
  }
  return { name: template.name, description: template.description };
}
