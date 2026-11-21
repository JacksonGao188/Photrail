import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type { ReactNode } from "react";
import { THEMES, isThemeId } from "@trailog/shared";
import type { ThemeId } from "@trailog/shared";

export type Theme = ThemeId;

/** 五态切换顺序：浅色 → 暗夜 → 粉色 → 蓝色 → 紫色 → 浅色（与共享包 THEMES 一致） */
export const THEME_ORDER: readonly Theme[] = THEMES.map((theme) => theme.id);

const STORAGE_KEY = "trailog.theme";

/** 每个主题对应的浏览器地址栏 / 状态栏颜色 */
export const THEME_COLORS: Record<Theme, string> = Object.fromEntries(
  THEMES.map((theme) => [theme.id, theme.color]),
) as Record<Theme, string>;

/** 主题对应的 <html> 类名，样式表据此覆盖 CSS 变量 */
const THEME_CLASSES: Record<Theme, string> = Object.fromEntries(
  THEMES.map((theme) => [theme.id, theme.className]),
) as Record<Theme, string>;

const THEME_LABELS: Record<Theme, string> = Object.fromEntries(
  THEMES.map((theme) => [theme.id, theme.name]),
) as Record<Theme, string>;

/** 开关上的短文案，用于五态 Switch 的刻度标签 */
const THEME_SHORT_LABELS: Record<Theme, string> = Object.fromEntries(
  THEMES.map((theme) => [theme.id, theme.label]),
) as Record<Theme, string>;

interface ThemeContextValue {
  theme: Theme;
  setTheme: (theme: Theme) => void;
  /** 按 light → dark → pink → blue → purple 循环切换 */
  toggle: () => void;
  /** 当前主题的中文名称，可直接用于按钮文案 */
  themeLabel: string;
  /** 当前主题在 THEME_ORDER 中的下标（0/1/2/3/4），供五态 Switch 定位滑块 */
  themeIndex: number;
  /** 五态 Switch 的刻度文案，顺序与 THEME_ORDER 一致 */
  themeOptions: readonly { value: Theme; label: string }[];
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

/** localStorage 里的值不可信，只接受已知主题 */
export function isTheme(value: unknown): value is Theme {
  return isThemeId(value);
}

export function nextTheme(theme: Theme): Theme {
  const index = THEME_ORDER.indexOf(theme);
  return THEME_ORDER[(index + 1) % THEME_ORDER.length];
}

export function themeLabel(theme: Theme): string {
  return THEME_LABELS[theme];
}

export function themeShortLabel(theme: Theme): string {
  return THEME_SHORT_LABELS[theme];
}

/** 五态 Switch 的刻度文案，顺序与 THEME_ORDER 一致 */
export const THEME_OPTIONS: readonly { value: Theme; label: string }[] = THEME_ORDER.map(
  (value) => ({ value, label: THEME_SHORT_LABELS[value] }),
);

function systemTheme(): Theme {
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

function readStoredTheme(): Theme | null {
  if (typeof window === "undefined") return null;
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    return isTheme(saved) ? saved : null;
  } catch {
    // 隐私模式下 localStorage 可能不可用
    return null;
  }
}

function readInitialTheme(): Theme {
  if (typeof document !== "undefined") {
    const root = document.documentElement;
    // 首屏脚本已按 THEME_CLASSES 写好类名，这里按同一份映射反查
    const fromClass = THEME_ORDER.find((key) => root.classList.contains(THEME_CLASSES[key]));
    if (fromClass) return fromClass;
  }
  const stored = readStoredTheme();
  if (stored) return stored;
  if (typeof window === "undefined") return "light";
  return systemTheme();
}

function applyTheme(theme: Theme) {
  const root = document.documentElement;
  (Object.keys(THEME_CLASSES) as Theme[]).forEach((key) => {
    root.classList.toggle(THEME_CLASSES[key], key === theme);
  });
  root.style.colorScheme = theme === "dark" ? "dark" : "light";
  document
    .querySelector('meta[name="theme-color"]')
    ?.setAttribute("content", THEME_COLORS[theme]);
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setThemeState] = useState<Theme>(readInitialTheme);

  useEffect(() => {
    applyTheme(theme);
  }, [theme]);

  // 用户尚未手动选择时，跟随系统主题变化
  useEffect(() => {
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = (event: MediaQueryListEvent) => {
      if (!readStoredTheme()) {
        setThemeState(event.matches ? "dark" : "light");
      }
    };
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  const setTheme = useCallback((next: Theme) => {
    if (!isTheme(next)) return;
    try {
      window.localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // 存储不可用时仅切换当前会话
    }
    setThemeState(next);
  }, []);

  const toggle = useCallback(() => {
    setThemeState((prev) => {
      const next = nextTheme(prev);
      try {
        window.localStorage.setItem(STORAGE_KEY, next);
      } catch {
        // 存储不可用时仅切换当前会话
      }
      return next;
    });
  }, []);

  const value = useMemo(
    () => ({
      theme,
      setTheme,
      toggle,
      themeLabel: THEME_LABELS[theme],
      themeIndex: THEME_ORDER.indexOf(theme),
      themeOptions: THEME_OPTIONS,
    }),
    [theme, setTheme, toggle],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error("useTheme 必须在 ThemeProvider 内使用");
  return ctx;
}

/** 以 <html class="dark"> 为准读取当前主题；不订阅 context，因此不会触发重渲染。 */
export function isDarkTheme(): boolean {
  if (typeof document === "undefined") return false;
  return document.documentElement.classList.contains("dark");
}

/**
 * 监听明暗主题切换，但不会让调用组件重渲染。
 * 回调在 <html class="dark"> 变化后执行，适合就地换肤（地图实例、SVG 等）。
 */
export function useThemeChange(onChange: (isDark: boolean) => void) {
  const callbackRef = useRef(onChange);
  callbackRef.current = onChange;

  useEffect(() => {
    let last = isDarkTheme();
    const observer = new MutationObserver(() => {
      const next = isDarkTheme();
      if (next === last) return;
      last = next;
      callbackRef.current(next);
    });
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["class"],
    });
    return () => observer.disconnect();
  }, []);
}
