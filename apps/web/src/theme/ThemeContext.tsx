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
import { THEMES, isThemeId } from "@photrail/shared";
import type { ThemeId } from "@photrail/shared";
import { getStoredLocale, translate } from "@/i18n/LocaleContext";

export type Theme = ThemeId;

/** 用户可选的三档：白日 / 暗黑 / 跟随系统 */
export type ThemeMode = Theme | "system";

const INITIAL_LOCALE = getStoredLocale();
export const THEME_MODES: readonly { value: ThemeMode; label: string }[] = [
  { value: "light", label: translate(INITIAL_LOCALE, "theme.light") },
  { value: "dark", label: translate(INITIAL_LOCALE, "theme.dark") },
  { value: "system", label: translate(INITIAL_LOCALE, "theme.system") },
];

const STORAGE_KEY = "photrail.theme";
/** 旧品牌名「行迹 Trailog」时期的存储键：读取时兼容并迁移到新键 */
const LEGACY_STORAGE_KEY = "trailog.theme";

/** 每个主题对应的浏览器地址栏 / 状态栏颜色 */
export const THEME_COLORS: Record<Theme, string> = Object.fromEntries(
  THEMES.map((theme) => [theme.id, theme.color]),
) as Record<Theme, string>;

/** 主题对应的 <html> 类名，样式表据此覆盖 CSS 变量 */
const THEME_CLASSES: Record<Theme, string> = Object.fromEntries(
  THEMES.map((theme) => [theme.id, theme.className]),
) as Record<Theme, string>;

interface ThemeContextValue {
  /** 当前生效的明暗主题（「跟随系统」已按系统外观解析） */
  theme: Theme;
  /** 用户选择：light / dark / system */
  mode: ThemeMode;
  setMode: (mode: ThemeMode) => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

/** localStorage 里的值不可信，只接受 light / dark / system */
export function isThemeMode(value: unknown): value is ThemeMode {
  return value === "system" || isThemeId(value);
}

function systemTheme(): Theme {
  if (typeof window === "undefined") return "light";
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

function readStoredMode(): ThemeMode {
  if (typeof window === "undefined") return "system";
  try {
    const saved =
      window.localStorage.getItem(STORAGE_KEY) ??
      window.localStorage.getItem(LEGACY_STORAGE_KEY);
    if (saved && isThemeMode(saved)) {
      window.localStorage.setItem(STORAGE_KEY, saved);
      window.localStorage.removeItem(LEGACY_STORAGE_KEY);
      return saved;
    }
    // 旧版本存下的粉色 / 蓝色 / 黄色等已下线主题统一回落到「跟随系统」
    return "system";
  } catch {
    // 隐私模式下 localStorage 可能不可用
    return "system";
  }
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
  const [mode, setModeState] = useState<ThemeMode>(readStoredMode);
  // 系统外观单独存一份，切到「跟随系统」或系统外观变化时即时生效
  const [system, setSystem] = useState<Theme>(systemTheme);

  const theme: Theme = mode === "system" ? system : mode;

  useEffect(() => {
    applyTheme(theme);
  }, [theme]);

  // 监听系统主题变化
  useEffect(() => {
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = (event: MediaQueryListEvent) => {
      setSystem(event.matches ? "dark" : "light");
    };
    setSystem(mq.matches ? "dark" : "light");
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  const setMode = useCallback((next: ThemeMode) => {
    if (!isThemeMode(next)) return;
    try {
      window.localStorage.setItem(STORAGE_KEY, next);
      window.localStorage.removeItem(LEGACY_STORAGE_KEY);
    } catch {
      // 存储不可用时仅切换当前会话
    }
    setModeState(next);
  }, []);

  const value = useMemo(
    () => ({ theme, mode, setMode }),
    [theme, mode, setMode],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error(translate(getStoredLocale(), "shell.theme.providerError"));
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
