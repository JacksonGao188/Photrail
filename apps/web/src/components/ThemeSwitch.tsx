import { cn } from "@/lib/utils";
import { useLocale } from "@/i18n/LocaleContext";
import type { MessageKey } from "@/i18n/LocaleContext";
import { THEME_MODES, useTheme } from "@/theme/ThemeContext";

const THEME_LABEL_KEYS: Record<string, MessageKey> = {
  light: "theme.light",
  dark: "theme.dark",
  system: "theme.system",
};

/**
 * 三档主题选择：白日 / 暗黑 / 跟随系统。
 * 放在设置页的「外观」分区里，不再占据侧栏与移动端顶栏。
 */
export function ThemeSwitch({ className }: { className?: string }) {
  const { mode, setMode } = useTheme();
  const { t } = useLocale();

  return (
    <div
      role="radiogroup"
      aria-label={t("theme.label")}
      className={cn(
        "inline-flex shrink-0 items-center gap-0.5 rounded-full border border-line bg-paper p-0.5",
        className,
      )}
    >
      {THEME_MODES.map((option) => {
        const checked = mode === option.value;
        return (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={checked}
            onClick={() => setMode(option.value)}
            className={cn(
              "rounded-full px-3 py-1.5 text-xs transition",
              checked ? "bg-ink font-medium text-paper" : "text-stone hover:text-ink",
            )}
          >
            {t(THEME_LABEL_KEYS[option.value] ?? "theme.system")}
          </button>
        );
      })}
    </div>
  );
}
