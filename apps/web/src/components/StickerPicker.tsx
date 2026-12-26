import { useState } from "react";
import { StickerArt } from "@/components/StickerArt";
import { useLocale } from "@/i18n/LocaleContext";
import { EMOJI_GROUPS, STICKER_PACKS, emojiGroupLabel, stickerLabel, stickerPackName } from "@/lib/stickers";
import type { Sticker } from "@/lib/stickers";
import { cn } from "@/lib/utils";

interface StickerPickerProps {
  onEmoji: (emoji: string) => void;
  onSticker: (sticker: Sticker) => void;
  disabled?: boolean;
}

/** 聊天输入框上方的表情 / 表情包面板。 */
export function StickerPicker({ onEmoji, onSticker, disabled }: StickerPickerProps) {
  const { locale, t } = useLocale();
  const [tab, setTab] = useState(EMOJI_GROUPS[0].id);
  const tabs = [
    ...EMOJI_GROUPS.map((group) => ({
      id: group.id,
      label: emojiGroupLabel(group, locale),
      kind: "emoji" as const,
    })),
    { id: "stickers", label: t("create.stickers.tab"), kind: "sticker" as const },
  ];
  const active = tabs.find((item) => item.id === tab) ?? tabs[0];
  const emojiGroup = EMOJI_GROUPS.find((group) => group.id === tab);

  return (
    <div className="absolute bottom-full left-0 right-0 z-20 mb-2 overflow-hidden rounded-2xl border border-line bg-paper shadow-[0_12px_44px_rgba(28,25,23,0.16)]">
      <div className="flex items-center gap-1 overflow-x-auto border-b border-line px-2 py-1.5">
        {tabs.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id)}
            className={cn(
              "shrink-0 rounded-full px-2.5 py-1 text-[11px] font-medium transition",
              tab === item.id ? "bg-ink text-paper" : "text-stone hover:bg-cream hover:text-ink",
            )}
          >
            {item.label}
          </button>
        ))}
      </div>

      <div className="max-h-[232px] overflow-y-auto p-2">
        {active.kind === "emoji" && emojiGroup ? (
          <div className="grid grid-cols-8 gap-0.5">
            {emojiGroup.emojis.map((emoji) => (
              <button
                key={emoji}
                type="button"
                onClick={() => onEmoji(emoji)}
                aria-label={t("create.stickers.insertEmoji", { emoji })}
                className="flex h-8 items-center justify-center rounded-lg text-xl transition hover:bg-cream active:scale-95"
              >
                {emoji}
              </button>
            ))}
          </div>
        ) : (
          <div className="space-y-3">
            {STICKER_PACKS.map((pack) => (
              <div key={pack.id}>
                <p className="mb-1.5 px-1 text-[11px] font-medium tracking-[0.02em] text-stone">
                  {stickerPackName(pack, locale)}
                </p>
                <div className="grid grid-cols-4 gap-1.5 sm:grid-cols-6">
                  {pack.stickers.map((sticker) => (
                    <button
                      key={sticker.id}
                      type="button"
                      onClick={() => onSticker(sticker)}
                      disabled={disabled}
                      aria-label={t("create.stickers.sendSticker", { label: stickerLabel(sticker, locale) })}
                      className="flex items-center justify-center rounded-2xl p-1 transition hover:bg-cream active:scale-95 disabled:opacity-50"
                    >
                      <StickerArt sticker={sticker} size="sm" />
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
