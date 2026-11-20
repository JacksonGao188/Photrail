import { cn } from "@/lib/utils";
import { THEME_ORDER, useTheme } from "@/theme/ThemeContext";

/**
 * 三态主题开关：浅色 → 暗夜 → 粉色。
 * 交互沿用项目里已有的 peer-checkbox 开关样式（见 SettingsPage 的隐私开关），
 * 只是把两态滑块换成按 THEME_ORDER 下标定位的三态滑块。
 *
 * 尺寸：轨道 h-6 w-14（56px），滑块 h-5 w-5（20px），四周留 2px 内边距。
 * 滑块位移 = 下标 × (轨道宽 - 滑块宽 - 2 × 内边距) / (档位数 - 1)
 *        = 下标 × (56 - 20 - 4) / 2 = 下标 × 16px，
 * 因此最后一档正好贴住右侧内边距，不会溢出轨道。
 */
const TRACK_WIDTH = 56;
const THUMB_WIDTH = 20;
const THUMB_INSET = 2;
const THUMB_STEP =
  (TRACK_WIDTH - THUMB_WIDTH - THUMB_INSET * 2) / Math.max(THEME_ORDER.length - 1, 1);

export function ThemeSwitch({ className }: { className?: string }) {
  const { theme, themeIndex, themeOptions, setTheme } = useTheme();
  const count = THEME_ORDER.length;

  return (
    <div className={cn("flex items-center gap-2.5", className)}>
      <span className="relative inline-flex shrink-0">
        <input
          type="checkbox"
          role="switch"
          checked={theme !== "light"}
          onChange={(e) => setTheme(e.target.checked ? "dark" : "light")}
          aria-label="主题开关"
          aria-checked={theme !== "light"}
          className="peer sr-only"
        />
        <span className="block h-6 w-14 rounded-full bg-line transition peer-checked:bg-ink peer-focus-visible:ring-2 peer-focus-visible:ring-ink/30" />
        <span
          className="pointer-events-none absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform duration-200 ease-[cubic-bezier(0.22,1,0.36,1)]"
          style={{ transform: `translateX(${themeIndex * THUMB_STEP}px)` }}
        />
      </span>

      <span className="flex items-center gap-1.5 text-[11px] text-stone">
        {themeOptions.map((option) => (
          <button
            key={option.value}
            type="button"
            onClick={() => setTheme(option.value)}
            aria-pressed={theme === option.value}
            className={cn(
              "rounded px-1 py-0.5 transition-colors duration-150",
              theme === option.value ? "font-medium text-ink" : "hover:text-ink",
            )}
          >
            {option.label}
          </button>
        ))}
        <span className="sr-only">{`共 ${count} 种主题，当前为${themeOptions[themeIndex]?.label ?? ""}`}</span>
      </span>
    </div>
  );
}
