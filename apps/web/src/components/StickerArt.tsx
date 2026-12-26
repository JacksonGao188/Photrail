import { useLocale } from "@/i18n/LocaleContext";
import { stickerLabel } from "@/lib/stickers";
import type { Sticker } from "@/lib/stickers";
import { cn } from "@/lib/utils";

const SIZES = {
  sm: { box: "h-16 w-16 rounded-2xl", emoji: "text-[26px]", label: "bottom-1 text-[8px]" },
  md: { box: "h-28 w-28 rounded-[28px]", emoji: "text-[46px]", label: "bottom-2 text-[10px]" },
} as const;

/** 表情包贴纸：渐变底 + 大号表情 + 标签，聊天与选择面板共用。 */
export function StickerArt({
  sticker,
  size = "md",
  className,
}: {
  sticker: Sticker;
  size?: keyof typeof SIZES;
  className?: string;
}) {
  const { locale } = useLocale();
  const scale = SIZES[size];
  return (
    <span
      className={cn(
        "relative flex shrink-0 items-center justify-center overflow-hidden bg-gradient-to-br shadow-sm",
        sticker.bg,
        scale.box,
        className,
      )}
    >
      <span className="absolute -right-3 -top-4 h-12 w-12 rounded-full bg-white/20" />
      <span className="absolute -bottom-4 -left-3 h-11 w-11 rounded-full bg-white/15" />
      <span className={cn("relative leading-none drop-shadow-sm", scale.emoji)}>{sticker.emoji}</span>
      <span
        className={cn(
          "absolute inset-x-0 truncate px-1 text-center font-semibold tracking-wide text-white/95",
          scale.label,
        )}
      >
        {stickerLabel(sticker, locale)}
      </span>
    </span>
  );
}
