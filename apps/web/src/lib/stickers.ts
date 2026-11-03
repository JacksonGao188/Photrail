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
      { id: "set_off", emoji: "✈️", label: "出发啦", bg: "from-sky-400 to-indigo-500" },
      { id: "sunset", emoji: "🌅", label: "看日落", bg: "from-orange-300 to-rose-400" },
      { id: "hiking", emoji: "⛰️", label: "去爬山", bg: "from-emerald-400 to-teal-600" },
      { id: "coffee", emoji: "☕", label: "歇会儿", bg: "from-amber-300 to-orange-500" },
      { id: "snapshot", emoji: "📸", label: "拍一张", bg: "from-violet-400 to-fuchsia-500" },
      { id: "noodles", emoji: "🍜", label: "干饭了", bg: "from-rose-400 to-red-500" },
      { id: "rainy", emoji: "🌧️", label: "下雨了", bg: "from-slate-500 to-slate-800" },
      { id: "sleepy", emoji: "😴", label: "困了", bg: "from-indigo-400 to-purple-600" },
    ],
  },
  {
    id: "mood",
    name: "小心情",
    stickers: [
      { id: "love_it", emoji: "🥰", label: "喜欢", bg: "from-pink-400 to-rose-500" },
      { id: "lol", emoji: "🤣", label: "哈哈哈", bg: "from-yellow-300 to-amber-500" },
      { id: "wow", emoji: "🤩", label: "太美了", bg: "from-cyan-400 to-blue-600" },
      { id: "all_good", emoji: "👌", label: "没问题", bg: "from-teal-300 to-cyan-600" },
      { id: "cheers", emoji: "🥂", label: "干杯", bg: "from-purple-400 to-indigo-600" },
      { id: "great", emoji: "💯", label: "满分", bg: "from-lime-400 to-emerald-600" },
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
