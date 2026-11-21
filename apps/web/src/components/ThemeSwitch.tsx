import { cn } from "@/lib/utils";
import { THEME_ORDER, useTheme } from "@/theme/ThemeContext";

/**
 * 五态主题开关：浅色 → 暗夜 → 粉色 → 蓝色 → 紫色。
 * 交互沿用项目里已有的 peer-checkbox 开关样式（见 SettingsPage 的隐私开关），
 * 只是把两态滑块换成按 THEME_ORDER 下标定位的五态滑块。
 *
 * 尺寸：轨道 h-7（28px），五档文字「浅色 / 暗夜 / 粉色 / 蓝色 / 紫色」直接内嵌在轨道里，
 * 每档占 40px，轨道宽 = 档位数 × 40 = 200px，滑块 h-6 w-9（24 × 36px），
 * 四周留 2px 内边距，因此滑块正好盖住当前档位的文字。
 * 滑块位移 = 下标 × (轨道宽 - 滑块宽 - 2 × 内边距) / (档位数 - 1)
 *        = 下标 × (200 - 36 - 4) / 4 = 下标 × 40px，
 * 因此最后一档正好贴住右侧内边距，不会溢出轨道。
 *
 * 文字对比度：轨道底色随主题变化（浅色为 bg-line，暗夜/粉色/蓝色/紫色为 bg-ink），
 * 因此文字颜色不能写死，而是按「轨道底色」与「滑块底色」分别取反色：
 * - 未选中档位压在轨道上，用 --color-track-fg（轨道底色的反色）；
 * - 选中档位被滑块盖住，用 --color-thumb-fg（滑块底色的反色）。
 * 两组变量在 styles.css 里按 .dark / .theme-pink / .theme-blue / .theme-purple 覆盖，
 * 切换主题时自动跟随。
 *
 * 注意：轨道底色由 peer-checked:bg-ink 决定，而 peer-checked 只看「是否非浅色」，
 * 所以粉色/蓝色/紫色主题下轨道同样是 bg-ink（各自主题的深墨），而不是 bg-line。
 * 因此这些主题的 --color-track-fg 必须按深墨轨道取反色（浅粉 / 浅蓝 / 浅紫），
 * 否则未选中的刻度会变成深墨压深墨，几乎看不见。
 */
const TRACK_HEIGHT = 28;
const TRACK_WIDTH = 200;
const THUMB_WIDTH = 36;
const THUMB_HEIGHT = 24;
const THUMB_INSET = 2;
const THUMB_STEP =
  (TRACK_WIDTH - THUMB_WIDTH - THUMB_INSET * 2) / Math.max(THEME_ORDER.length - 1, 1);

export function ThemeSwitch({ className }: { className?: string }) {
  const { theme, themeIndex, themeOptions, setTheme } = useTheme();
  const count = THEME_ORDER.length;

  return (
    <div className={cn("flex items-center", className)}>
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
        {/* 轨道：文字内嵌，宽度随档位数与文字长度自适应 */}
        <span
          className="relative flex items-center rounded-full bg-line p-0.5 transition-colors peer-checked:bg-ink peer-focus-visible:ring-2 peer-focus-visible:ring-ink/30"
          style={{ height: TRACK_HEIGHT, width: TRACK_WIDTH }}
        >
          {themeOptions.map((option) => {
            const active = theme === option.value;
            return (
              <button
                key={option.value}
                type="button"
                onClick={() => setTheme(option.value)}
                aria-pressed={active}
                className={cn(
                  "relative z-10 flex h-6 flex-1 items-center justify-center rounded-full text-[11px] leading-none transition-colors duration-150",
                  // 选中档位压在滑块上，未选中档位压在轨道上，各自取所在底色的反色
                  active
                    ? "font-medium text-(--color-thumb-fg)"
                    : "text-(--color-track-fg) hover:text-(--color-thumb-fg)",
                )}
              >
                {option.label}
              </button>
            );
          })}
          {/* 滑块：盖住当前档位的文字，文字反色显示 */}
          <span
            aria-hidden
            className="pointer-events-none absolute left-0.5 top-0.5 rounded-full bg-white shadow transition-transform duration-200 ease-[cubic-bezier(0.22,1,0.36,1)]"
            style={{
              width: THUMB_WIDTH,
              height: THUMB_HEIGHT,
              transform: `translateX(${themeIndex * THUMB_STEP}px)`,
            }}
          />
        </span>
        <span className="sr-only">{`共 ${count} 种主题，当前为${themeOptions[themeIndex]?.label ?? ""}`}</span>
      </span>
    </div>
  );
}
