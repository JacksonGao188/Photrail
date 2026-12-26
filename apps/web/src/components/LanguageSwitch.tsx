import { cn } from "@/lib/utils";
import { LOCALES, useLocale } from "@/i18n/LocaleContext";

/**
 * 界面语言切换：简体中文 / English。
 * 放在设置页的「外观」分区里，选择立即生效并写入 localStorage。
 */
export function LanguageSwitch({ className }: { className?: string }) {
  const { locale, setLocale, t } = useLocale();

  return (
    <div
      role="radiogroup"
      aria-label={t("settings.appearance.language.title")}
      className={cn(
        "inline-flex shrink-0 items-center gap-0.5 rounded-full border border-line bg-paper p-0.5",
        className,
      )}
    >
      {LOCALES.map((option) => {
        const checked = locale === option.id;
        return (
          <button
            key={option.id}
            type="button"
            role="radio"
            aria-checked={checked}
            lang={option.id}
            onClick={() => setLocale(option.id)}
            className={cn(
              "rounded-full px-3 py-1.5 text-xs transition",
              checked ? "bg-ink font-medium text-paper" : "text-stone hover:text-ink",
            )}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
