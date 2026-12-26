/** 私信表情与表情包目录：表情插入输入框，表情包点击直接发送。 */

import { getStoredLocale, translate } from "@/i18n/LocaleContext";
import type { Locale, MessageKey } from "@/i18n/LocaleContext";

export interface EmojiGroup {
  id: string;
  labelKey: MessageKey;
  emojis: string[];
}

export const EMOJI_GROUPS: EmojiGroup[] = [
  {
    id: "common",
    labelKey: "create.stickers.group.common",
    emojis: [
      "😀", "😁", "😂", "🤣", "😊", "😍", "🥰", "😘",
      "😎", "🤩", "🥳", "😭", "😢", "😤", "😡", "🤔",
      "😴", "🙄", "😅", "😇", "🤗", "🤭", "😳", "🤫",
    ],
  },
  {
    id: "gesture",
    labelKey: "create.stickers.group.gesture",
    emojis: [
      "👍", "👎", "👏", "🙌", "🤝", "🙏", "👌", "✌️",
      "🤞", "💪", "👋", "🤙", "🫶", "✍️", "👀", "🫡",
    ],
  },
  {
    id: "travel",
    labelKey: "create.stickers.group.travel",
    emojis: [
      "✈️", "🧳", "🗺️", "🧭", "🏔️", "🌄", "🌅", "🏖️",
      "🚗", "🚄", "🚲", "📸", "🍜", "🍵", "🎒", "⛺",
    ],
  },
  {
    id: "symbol",
    labelKey: "create.stickers.group.symbol",
    emojis: [
      "❤️", "🧡", "💛", "💚", "💙", "💜", "🔥", "✨",
      "🎉", "⭐", "💯", "✅", "☀️", "🌙", "🌈", "💫",
    ],
  },
];

export interface Sticker {
  id: string;
  emoji: string;
  labelKey: MessageKey;
  /** 渐变背景，完整类名以便 Tailwind 构建时保留 */
  bg: string;
}

export interface StickerPack {
  id: string;
  nameKey: MessageKey;
  stickers: Sticker[];
}

export const STICKER_PACKS: StickerPack[] = [
  {
    id: "travel",
    nameKey: "create.stickers.pack.travel",
    stickers: [
      { id: "set_off", emoji: "✈️", labelKey: "create.stickers.label.setOff", bg: "from-[#4a4640] to-[#171614]" },
      { id: "sunset", emoji: "🌅", labelKey: "create.stickers.label.sunset", bg: "from-[#3f3b34] to-[#171614]" },
      { id: "hiking", emoji: "⛰️", labelKey: "create.stickers.label.hiking", bg: "from-[#57524a] to-[#1f1e1b]" },
      { id: "coffee", emoji: "☕", labelKey: "create.stickers.label.coffee", bg: "from-[#35322c] to-[#121110]" },
      { id: "snapshot", emoji: "📸", labelKey: "create.stickers.label.snapshot", bg: "from-[#4a4640] to-[#1f1e1b]" },
      { id: "noodles", emoji: "🍜", labelKey: "create.stickers.label.noodles", bg: "from-[#3f3b34] to-[#121110]" },
      { id: "rainy", emoji: "🌧️", labelKey: "create.stickers.label.rainy", bg: "from-[#57524a] to-[#171614]" },
      { id: "sleepy", emoji: "😴", labelKey: "create.stickers.label.sleepy", bg: "from-[#35322c] to-[#1f1e1b]" },
    ],
  },
  {
    id: "mood",
    nameKey: "create.stickers.pack.mood",
    stickers: [
      { id: "love_it", emoji: "🥰", labelKey: "create.stickers.label.loveIt", bg: "from-[#4a4640] to-[#121110]" },
      { id: "lol", emoji: "🤣", labelKey: "create.stickers.label.lol", bg: "from-[#3f3b34] to-[#1f1e1b]" },
      { id: "wow", emoji: "🤩", labelKey: "create.stickers.label.wow", bg: "from-[#57524a] to-[#121110]" },
      { id: "all_good", emoji: "👌", labelKey: "create.stickers.label.allGood", bg: "from-[#35322c] to-[#171614]" },
      { id: "cheers", emoji: "🥂", labelKey: "create.stickers.label.cheers", bg: "from-[#4a4640] to-[#1f1e1b]" },
      { id: "great", emoji: "💯", labelKey: "create.stickers.label.great", bg: "from-[#3f3b34] to-[#121110]" },
    ],
  },
];

export const ALL_STICKERS: Sticker[] = STICKER_PACKS.flatMap((pack) => pack.stickers);

export function findSticker(id: string | undefined): Sticker | undefined {
  if (!id) return undefined;
  return ALL_STICKERS.find((sticker) => sticker.id === id);
}

export function emojiGroupLabel(group: EmojiGroup, locale: Locale = getStoredLocale()): string {
  return translate(locale, group.labelKey);
}

export function stickerPackName(pack: StickerPack, locale: Locale = getStoredLocale()): string {
  return translate(locale, pack.nameKey);
}

export function stickerLabel(sticker: Sticker, locale: Locale = getStoredLocale()): string {
  return translate(locale, sticker.labelKey);
}

// 只包含表情（可带空白 / 组合符号）的纯文本消息，渲染成大号表情。
const EMOJI_ONLY = new RegExp(
  "^(?=.*\\p{Extended_Pictographic})[\\p{Extended_Pictographic}\\p{Emoji_Component}\\p{M}\\u200d\\ufe0f\\s]+$",
  "u",
);

export function isEmojiOnly(value: string): boolean {
  const text = value.trim();
  return text.length > 0 && text.length <= 40 && EMOJI_ONLY.test(text);
}
