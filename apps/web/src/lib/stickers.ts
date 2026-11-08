/** 私信表情与表情包目录：表情插入输入框，表情包点击直接发送。 */

export interface EmojiGroup {
  id: string;
  label: string;
  emojis: string[];
}

export const EMOJI_GROUPS: EmojiGroup[] = [
  {
    id: "common",
    label: "常用",
    emojis: [
      "😀", "😁", "😂", "🤣", "😊", "😍", "🥰", "😘",
      "😎", "🤩", "🥳", "😭", "😢", "😤", "😡", "🤔",
      "😴", "🙄", "😅", "😇", "🤗", "🤭", "😳", "🤫",
    ],
  },
  {
    id: "gesture",
    label: "手势",
    emojis: [
      "👍", "👎", "👏", "🙌", "🤝", "🙏", "👌", "✌️",
      "🤞", "💪", "👋", "🤙", "🫶", "✍️", "👀", "🫡",
    ],
  },
  {
    id: "travel",
    label: "旅行",
    emojis: [
      "✈️", "🧳", "🗺️", "🧭", "🏔️", "🌄", "🌅", "🏖️",
      "🚗", "🚄", "🚲", "📸", "🍜", "🍵", "🎒", "⛺",
    ],
  },
  {
    id: "symbol",
    label: "符号",
    emojis: [
      "❤️", "🧡", "💛", "💚", "💙", "💜", "🔥", "✨",
      "🎉", "⭐", "💯", "✅", "☀️", "🌙", "🌈", "💫",
    ],
  },
];

export interface Sticker {
  id: string;
  emoji: string;
  label: string;
  /** 渐变背景，完整类名以便 Tailwind 构建时保留 */
  bg: string;
}

export interface StickerPack {
  id: string;
  name: string;
  stickers: Sticker[];
}

export const STICKER_PACKS: StickerPack[] = [
  {
    id: "travel",
    name: "旅途中",
    stickers: [
      { id: "set_off", emoji: "✈️", label: "出发啦", bg: "from-[#4a4640] to-[#171614]" },
      { id: "sunset", emoji: "🌅", label: "看日落", bg: "from-[#3f3b34] to-[#171614]" },
      { id: "hiking", emoji: "⛰️", label: "去爬山", bg: "from-[#57524a] to-[#1f1e1b]" },
      { id: "coffee", emoji: "☕", label: "歇会儿", bg: "from-[#35322c] to-[#121110]" },
      { id: "snapshot", emoji: "📸", label: "拍一张", bg: "from-[#4a4640] to-[#1f1e1b]" },
      { id: "noodles", emoji: "🍜", label: "干饭了", bg: "from-[#3f3b34] to-[#121110]" },
      { id: "rainy", emoji: "🌧️", label: "下雨了", bg: "from-[#57524a] to-[#171614]" },
      { id: "sleepy", emoji: "😴", label: "困了", bg: "from-[#35322c] to-[#1f1e1b]" },
    ],
  },
  {
    id: "mood",
    name: "小心情",
    stickers: [
      { id: "love_it", emoji: "🥰", label: "喜欢", bg: "from-[#4a4640] to-[#121110]" },
      { id: "lol", emoji: "🤣", label: "哈哈哈", bg: "from-[#3f3b34] to-[#1f1e1b]" },
      { id: "wow", emoji: "🤩", label: "太美了", bg: "from-[#57524a] to-[#121110]" },
      { id: "all_good", emoji: "👌", label: "没问题", bg: "from-[#35322c] to-[#171614]" },
      { id: "cheers", emoji: "🥂", label: "干杯", bg: "from-[#4a4640] to-[#1f1e1b]" },
      { id: "great", emoji: "💯", label: "满分", bg: "from-[#3f3b34] to-[#121110]" },
    ],
  },
];

export const ALL_STICKERS: Sticker[] = STICKER_PACKS.flatMap((pack) => pack.stickers);

export function findSticker(id: string | undefined): Sticker | undefined {
  if (!id) return undefined;
  return ALL_STICKERS.find((sticker) => sticker.id === id);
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
