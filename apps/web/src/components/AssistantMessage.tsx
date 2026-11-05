import { useEffect, useMemo, useRef, useState } from "react";
import { Check, Copy, Database, Sparkles, Square, Volume2 } from "lucide-react";
import type { AIAssistantMessage, AIAssistantToolCall } from "@trailog/shared";
import { MarkdownText } from "@/components/MarkdownText";
import { useSpeech } from "@/lib/speech";
import { cn } from "@/lib/utils";

const TOOL_LABELS: Record<string, string> = {
  get_my_post_stats: "查询统计数据",
  search_posts: "检索动态",
  get_post_detail: "读取动态详情",
  create_post: "发布动态",
  update_post: "修改动态",
  delete_post: "删除动态",
  send_direct_message: "发送私信",
  search_users: "搜索用户",
};

/**
 * 一条助手对话消息。用户消息靠右，助手消息带工具调用摘要。
 *
 * animate 只对「本次刚刚完成」的助手消息生效：后端是一次性返回完整回答的，
 * 这里用打字机逐段揭示来模拟流式输出；历史消息始终一次性完整展示。
 */
export function AssistantMessageRow({
  message,
  animate = false,
  onTyped,
  onReveal,
}: {
  message: AIAssistantMessage;
  animate?: boolean;
  onTyped?: () => void;
  onReveal?: () => void;
}) {
  if (message.role === "user") {
    return (
      <div className="flex justify-end">
        <div className="flex max-w-[86%] flex-col items-end sm:max-w-[75%]">
          <div className="rounded-2xl rounded-br-md bg-ink px-4 py-2.5 text-paper shadow-sm">
            <p className="whitespace-pre-wrap break-words text-[14.5px] leading-relaxed">
              {message.content}
            </p>
          </div>
          <MessageMeta
            speechKey={message.id}
            createdAt={message.createdAt}
            content={message.content}
            align="right"
            speakable
          />
        </div>
      </div>
    );
  }

  const toolCalls = message.metadata?.toolCalls ?? [];
  return (
    <div className="flex gap-2.5 sm:gap-3">
      <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-coral to-pine text-white">
        <Sparkles size={15} />
      </span>
      <div className="min-w-0 flex-1">
        {toolCalls.length > 0 && <ToolCallSummary calls={toolCalls} />}
        <div className="rounded-2xl rounded-tl-md bg-cream/70 px-4 py-3">
          {animate ? (
            <TypewriterMarkdown text={message.content} onDone={onTyped} onReveal={onReveal} />
          ) : (
            <MarkdownText text={message.content} />
          )}
        </div>
        <MessageMeta
          speechKey={message.id}
          createdAt={message.createdAt}
          content={message.content}
          speakable
        />
      </div>
    </div>
  );
}

/** 消息底部的时间、一键复制，以及语音朗读。 */
function MessageMeta({
  speechKey,
  createdAt,
  content,
  align = "left",
  speakable = false,
}: {
  speechKey: string;
  createdAt?: string;
  content: string;
  align?: "left" | "right";
  /** 是否展示朗读按钮。 */
  speakable?: boolean;
}) {
  const [copied, setCopied] = useState(false);
  const timerRef = useRef(0);
  const { speaking, toggle, supported } = useSpeech(speechKey);

  useEffect(() => () => window.clearTimeout(timerRef.current), []);

  async function handleCopy() {
    try {
      await copyMessage(content);
      setCopied(true);
      window.clearTimeout(timerRef.current);
      timerRef.current = window.setTimeout(() => setCopied(false), 1600);
    } catch {
      // 复制失败时不打断阅读，保持原按钮状态即可。
    }
  }

  const time = formatMessageTime(createdAt);
  return (
    <div
      className={cn(
        "mt-1 flex items-center gap-2 px-1 text-[10.5px] text-stone/60",
        align === "right" && "justify-end",
      )}
    >
      {time && <span className="tabular-nums">{time}</span>}
      <button
        type="button"
        onClick={() => void handleCopy()}
        title={copied ? "已复制" : "复制这条消息"}
        aria-label={copied ? "已复制" : "复制这条消息"}
        className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 transition hover:bg-cream hover:text-ink"
      >
        {copied ? <Check size={11} className="text-pine" /> : <Copy size={11} />}
        <span>{copied ? "已复制" : "复制"}</span>
      </button>
      {speakable && supported && (
        <button
          type="button"
          onClick={() => toggle(content)}
          title={speaking ? "停止朗读" : "朗读这条消息"}
          aria-label={speaking ? "停止朗读" : "朗读这条消息"}
          aria-pressed={speaking}
          className={cn(
            "inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 transition hover:bg-cream hover:text-ink",
            speaking && "text-coral",
          )}
        >
          {speaking ? <Square size={11} /> : <Volume2 size={11} />}
          <span>{speaking ? "停止" : "朗读"}</span>
        </button>
      )}
    </div>
  );
}

/** 今天的消息只显示时分，今年的补上日期，更早的带上年份。 */
function formatMessageTime(value?: string): string {
  if (!value) return "";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "";
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  const hm = `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  if (d.toDateString() === now.toDateString()) return hm;
  const md = `${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  if (d.getFullYear() === now.getFullYear()) return `${md} ${hm}`;
  return `${d.getFullYear()}-${md} ${hm}`;
}

/** 复制到剪贴板。非安全上下文（例如用 IP 访问的 http 页面）退回到 execCommand。 */
async function copyMessage(text: string) {
  if (navigator.clipboard && window.isSecureContext) {
    await navigator.clipboard.writeText(text);
    return;
  }
  const textarea = document.createElement("textarea");
  textarea.value = text;
  textarea.setAttribute("readonly", "");
  textarea.style.position = "fixed";
  textarea.style.top = "-1000px";
  document.body.appendChild(textarea);
  textarea.select();
  try {
    if (!document.execCommand("copy")) throw new Error("复制失败，请手动复制");
  } finally {
    textarea.remove();
  }
}

/**
 * 逐段揭示 Markdown 文本，制造「模型正在打字」的观感。
 *
 * 回答长度差异很大：短回答逐字推进，长回答按块推进，
 * 都控制在 1.4 秒左右播完，不会让用户为了看结论多等太久。
 * 文本末尾的 ▍ 是打字机光标，播完后自动消失。
 */
function TypewriterMarkdown({
  text,
  onDone,
  onReveal,
}: {
  text: string;
  onDone?: () => void;
  onReveal?: () => void;
}) {
  const chars = useMemo(() => Array.from(text), [text]);
  const [count, setCount] = useState(0);
  // 回调放进 ref：父组件重渲染不会重启动画。
  const onDoneRef = useRef(onDone);
  const onRevealRef = useRef(onReveal);
  onDoneRef.current = onDone;
  onRevealRef.current = onReveal;

  useEffect(() => {
    setCount(0);
    const total = chars.length;
    if (!total) {
      onDoneRef.current?.();
      return;
    }
    // 尊重系统的「减少动态效果」设置：直接完整展示。
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
      setCount(total);
      onDoneRef.current?.();
      return;
    }

    const step = Math.max(1, Math.ceil(total / 58));
    let current = 0;
    const timer = window.setInterval(() => {
      current = Math.min(total, current + step);
      setCount(current);
      if (current >= total) {
        window.clearInterval(timer);
        onDoneRef.current?.();
      }
    }, 24);
    return () => window.clearInterval(timer);
  }, [chars]);

  // 内容变高后跟着滚动到底部（父组件会判断用户是否仍停留在底部附近）。
  useEffect(() => {
    if (count > 0) onRevealRef.current?.();
  }, [count]);

  const typing = count < chars.length;
  return <MarkdownText text={typing ? `${chars.slice(0, count).join("")}▍` : text} />;
}

function ToolCallSummary({ calls }: { calls: AIAssistantToolCall[] }) {
  const names = useMemo(
    () => Array.from(new Set(calls.map((call) => TOOL_LABELS[call.name] || call.name))),
    [calls],
  );
  const failed = calls.some((call) => call.error);
  return (
    <details className="group mb-2 inline-block max-w-full rounded-xl border border-line bg-paper px-3 py-1.5 text-[11px] text-stone">
      <summary className="flex cursor-pointer select-none items-center gap-1.5 marker:content-none">
        <Database size={12} className={failed ? "text-like" : "text-pine"} />
        <span>
          {failed ? "工具调用失败" : "已使用"} {names.join(" · ")}
        </span>
        <span className="text-stone/60 transition group-open:rotate-180">⌄</span>
      </summary>
      <div className="mt-2 space-y-2 border-t border-line pt-2">
        {calls.map((call, index) => (
          <div key={`${call.name}-${index}`}>
            <p className="font-medium text-ink-soft">
              {TOOL_LABELS[call.name] || call.name}
              <span className="ml-1 font-normal text-stone">({call.name})</span>
            </p>
            {call.error ? (
              <p className="mt-0.5 text-[10.5px] text-like">{call.error}</p>
            ) : (
              call.output && (
                <pre className="mt-1 max-h-32 overflow-auto whitespace-pre-wrap break-all rounded-lg bg-cream p-2 text-[10px] leading-relaxed text-stone">
                  {call.output}
                </pre>
              )
            )}
          </div>
        ))}
      </div>
    </details>
  );
}
