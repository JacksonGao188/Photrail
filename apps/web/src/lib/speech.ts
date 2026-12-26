import { useCallback, useEffect, useState } from "react";
import { getStoredLocale, translate } from "@/i18n/LocaleContext";

/**
 * 浏览器语音朗读（Web Speech API）。
 *
 * 全局同一时间只朗读一条消息：开始新的一条会先取消上一条，
 * 所有订阅者通过 subscribeSpeech 同步按钮状态。
 */

type Listener = () => void;

/** 单段文本上限。部分浏览器朗读超长文本会提前中断，按句子切块规避。 */
const MAX_CHUNK = 160;

let activeKey: string | null = null;
// 持有朗读对象引用：部分浏览器会在播放途中回收 utterance，导致朗读无声中断。
let activeUtterance: SpeechSynthesisUtterance | null = null;
const listeners = new Set<Listener>();

function emit() {
  for (const listener of listeners) listener();
}

export function speechSupported(): boolean {
  return (
    typeof window !== "undefined" &&
    "speechSynthesis" in window &&
    typeof SpeechSynthesisUtterance !== "undefined"
  );
}

/** 订阅朗读状态变化，返回取消订阅函数。 */
export function subscribeSpeech(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function finish(key: string) {
  if (activeKey !== key) return;
  activeKey = null;
  activeUtterance = null;
  emit();
}

/** 停止当前朗读（可指定 key，只在该消息正在朗读时停止）。 */
export function stopSpeaking(key?: string) {
  if (key && activeKey !== key) return;
  activeKey = null;
  activeUtterance = null;
  if (speechSupported()) window.speechSynthesis.cancel();
  emit();
}

/**
 * 朗读 Markdown 文本。返回 false 表示当前环境不支持或没有可读内容。
 */
export function speakText(key: string, markdown: string): boolean {
  if (!speechSupported()) return false;
  const text = toSpeechText(markdown);
  if (!text) return false;

  const synth = window.speechSynthesis;
  synth.cancel();

  const chunks = splitForSpeech(text);
  if (!chunks.length) return false;

  activeKey = key;
  emit();

  chunks.forEach((chunk, index) => {
    const utterance = new SpeechSynthesisUtterance(chunk);
    utterance.lang = getStoredLocale() === "en" ? "en-US" : "zh-CN";
    utterance.rate = 1;
    const done = () => {
      // 只有最后一段结束才算整条读完；被取消时 activeKey 已变化，finish 会自动忽略。
      if (index === chunks.length - 1) finish(key);
    };
    utterance.onend = done;
    utterance.onerror = done;
    activeUtterance = utterance;
    synth.speak(utterance);
  });
  return true;
}

export function isSpeaking(key: string): boolean {
  return activeKey === key;
}

/** 消息朗读状态与开关。key 在同一消息生命周期内保持不变。 */
export function useSpeech(key: string) {
  const [speaking, setSpeaking] = useState(() => isSpeaking(key));

  useEffect(() => {
    setSpeaking(isSpeaking(key));
    return subscribeSpeech(() => setSpeaking(isSpeaking(key)));
  }, [key]);

  // 消息卸载（切换会话、清空对话）时停止仍在播放的朗读。
  useEffect(() => {
    return () => {
      if (isSpeaking(key)) stopSpeaking(key);
    };
  }, [key]);

  const toggle = useCallback(
    (markdown: string) => {
      if (isSpeaking(key)) {
        stopSpeaking(key);
        return;
      }
      speakText(key, markdown);
    },
    [key],
  );

  return { speaking, toggle, supported: speechSupported() };
}

/** 把 Markdown 转成适合朗读的纯文本，避免念出符号。 */
export function toSpeechText(markdown: string): string {
  const locale = getStoredLocale();
  return markdown
    .replace(/```[\s\S]*?```/g, `\n${translate(locale, "assistant.speech.codeBlockSkipped")}\n`)
    .replace(/<[^>]+>/g, "")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/^\s{0,3}#{1,6}\s+/gm, "")
    .replace(/^\s{0,3}>\s?/gm, "")
    .replace(/^\s*[-*+]\s+/gm, "")
    .replace(/^\s*\d+[.)]\s+/gm, "")
    .replace(/^\s*([-*_])\1{2,}\s*$/gm, "")
    .replace(/^\s*\|?[\s:|-]+\|?\s*$/gm, "")
    .replace(/\|/g, translate(locale, "assistant.speech.pipeSeparator"))
    .replace(/\*\*(.+?)\*\*/g, "$1")
    .replace(/__(.+?)__/g, "$1")
    .replace(/\*(.+?)\*/g, "$1")
    .replace(/~~(.+?)~~/g, "$1")
    .replace(/\n{2,}/g, "\n")
    .trim();
}

/** 按句末标点切块，单块不超过 MAX_CHUNK 个字符。 */
function splitForSpeech(text: string): string[] {
  const sentences = text.match(/[^。！？!?；;\n]+[。！？!?；;\n]*/g) ?? [text];
  const chunks: string[] = [];
  let buffer = "";

  const flush = () => {
    const value = buffer.trim();
    if (value) chunks.push(value);
    buffer = "";
  };

  for (const sentence of sentences) {
    if (sentence.length > MAX_CHUNK) {
      flush();
      for (let start = 0; start < sentence.length; start += MAX_CHUNK) {
        const part = sentence.slice(start, start + MAX_CHUNK).trim();
        if (part) chunks.push(part);
      }
      continue;
    }
    if (buffer.length + sentence.length > MAX_CHUNK) flush();
    buffer += sentence;
  }
  flush();
  return chunks;
}
