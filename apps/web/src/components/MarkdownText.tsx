import { Fragment } from "react";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * 轻量 Markdown 渲染器：只覆盖 AI 回复常用语法（标题、列表、表格、
 * 引用、代码块、加粗、行内代码、链接），避免为了展示聊天内容引入
 * 体积较大的第三方 Markdown 依赖。
 */
export function MarkdownText({ text, className }: { text: string; className?: string }) {
  return <div className={cn("space-y-2.5", className)}>{renderBlocks(text)}</div>;
}

const SPECIAL_START = /^(\s*```|\s*#{1,4}\s|\s*[-*]\s+|\s*\d+\.\s+|\s*>\s?|\s*\|.*\|\s*$|\s*---+)/;

function renderBlocks(text: string): ReactNode[] {
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  const blocks: ReactNode[] = [];
  let i = 0;
  let key = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!trimmed) {
      i += 1;
      continue;
    }

    // 代码块
    if (trimmed.startsWith("```")) {
      const lang = trimmed.slice(3).trim();
      const code: string[] = [];
      i += 1;
      while (i < lines.length && !lines[i].trim().startsWith("```")) {
        code.push(lines[i]);
        i += 1;
      }
      i += 1;
      blocks.push(
        <div key={key++} className="overflow-hidden rounded-xl border border-line bg-cream">
          {lang && (
            <div className="border-b border-line px-3 py-1.5 text-[10px] font-medium uppercase tracking-wide text-stone">
              {lang}
            </div>
          )}
          <pre className="overflow-x-auto p-3 text-[12.5px] leading-relaxed text-ink-soft">
            <code>{code.join("\n")}</code>
          </pre>
        </div>,
      );
      continue;
    }

    // 标题
    const heading = /^(#{1,4})\s+(.*)$/.exec(trimmed);
    if (heading) {
      const level = heading[1].length;
      const sizes = ["text-lg", "text-base", "text-[15px]", "text-sm"];
      blocks.push(
        <p key={key++} className={cn("display font-semibold text-ink", sizes[level - 1])}>
          {renderInline(heading[2], `h${key}`)}
        </p>,
      );
      i += 1;
      continue;
    }

    // 分割线
    if (/^\s*---+\s*$/.test(line)) {
      blocks.push(<hr key={key++} className="border-line" />);
      i += 1;
      continue;
    }

    // 表格
    if (isTableRow(line) && i + 1 < lines.length && isTableSeparator(lines[i + 1])) {
      const header = splitCells(line);
      i += 2;
      const rows: string[][] = [];
      while (i < lines.length && isTableRow(lines[i])) {
        rows.push(splitCells(lines[i]));
        i += 1;
      }
      blocks.push(
        <div key={key++} className="overflow-x-auto rounded-xl border border-line">
          <table className="w-full border-collapse text-left text-[12.5px]">
            <thead className="bg-cream text-stone">
              <tr>
                {header.map((cell, ci) => (
                  <th key={ci} className="whitespace-nowrap px-3 py-2 font-medium">
                    {renderInline(cell, `th${key}-${ci}`)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row, ri) => (
                <tr key={ri} className="border-t border-line">
                  {row.map((cell, ci) => (
                    <td key={ci} className="px-3 py-2 text-ink-soft">
                      {renderInline(cell, `td${key}-${ri}-${ci}`)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>,
      );
      continue;
    }

    // 引用
    if (/^\s*>\s?/.test(line)) {
      const quote: string[] = [];
      while (i < lines.length && /^\s*>\s?/.test(lines[i])) {
        quote.push(lines[i].replace(/^\s*>\s?/, ""));
        i += 1;
      }
      blocks.push(
        <blockquote key={key++} className="border-l-2 border-coral/50 pl-3 text-[13.5px] text-stone">
          {renderInline(quote.join(" "), `q${key}`)}
        </blockquote>,
      );
      continue;
    }

    // 无序列表
    if (/^\s*[-*]\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*[-*]\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^\s*[-*]\s+/, ""));
        i += 1;
      }
      blocks.push(
        <ul key={key++} className="list-disc space-y-1 pl-5 text-[14.5px] leading-relaxed">
          {items.map((item, ii) => (
            <li key={ii}>{renderInline(item, `li${key}-${ii}`)}</li>
          ))}
        </ul>,
      );
      continue;
    }

    // 有序列表
    if (/^\s*\d+\.\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^\s*\d+\.\s+/, ""));
        i += 1;
      }
      blocks.push(
        <ol key={key++} className="list-decimal space-y-1 pl-5 text-[14.5px] leading-relaxed">
          {items.map((item, ii) => (
            <li key={ii}>{renderInline(item, `ol${key}-${ii}`)}</li>
          ))}
        </ol>,
      );
      continue;
    }

    // 段落：合并到下一个空行或特殊块之前
    const paragraph: string[] = [trimmed];
    i += 1;
    while (i < lines.length && lines[i].trim() && !SPECIAL_START.test(lines[i])) {
      paragraph.push(lines[i].trim());
      i += 1;
    }
    blocks.push(
      <p key={key++} className="text-[14.5px] leading-relaxed text-ink-soft">
        {renderInline(paragraph.join(" "), `p${key}`)}
      </p>,
    );
  }
  return blocks;
}

function isTableRow(line: string): boolean {
  return line.includes("|") && line.trim().length > 0;
}

function isTableSeparator(line: string): boolean {
  return /^\s*\|?[\s:|-]+\|[\s:|-]*$/.test(line) && line.includes("-");
}

function splitCells(line: string): string[] {
  return line
    .trim()
    .replace(/^\|/, "")
    .replace(/\|$/, "")
    .split("|")
    .map((cell) => cell.trim());
}

const INLINE = /(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\([^)]+\))/g;

function renderInline(text: string, keyPrefix: string): ReactNode[] {
  const parts: ReactNode[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  INLINE.lastIndex = 0;

  while ((match = INLINE.exec(text)) !== null) {
    if (match.index > lastIndex) {
      parts.push(<Fragment key={`${keyPrefix}-t${lastIndex}`}>{text.slice(lastIndex, match.index)}</Fragment>);
    }
    const token = match[0];
    const key = `${keyPrefix}-m${match.index}`;
    if (token.startsWith("**")) {
      parts.push(
        <strong key={key} className="font-semibold text-ink">
          {token.slice(2, -2)}
        </strong>,
      );
    } else if (token.startsWith("`")) {
      parts.push(
        <code key={key} className="rounded bg-cream px-1 py-0.5 text-[0.9em] text-ink">
          {token.slice(1, -1)}
        </code>,
      );
    } else {
      const link = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(token);
      if (link) {
        parts.push(
          <a
            key={key}
            href={link[2]}
            target={link[2].startsWith("http") ? "_blank" : undefined}
            rel={link[2].startsWith("http") ? "noreferrer" : undefined}
            className="font-medium text-coral underline underline-offset-2 hover:text-coral-dark"
          >
            {link[1]}
          </a>,
        );
      } else {
        parts.push(<Fragment key={key}>{token}</Fragment>);
      }
    }
    lastIndex = match.index + token.length;
  }
  if (lastIndex < text.length) {
    parts.push(<Fragment key={`${keyPrefix}-tail`}>{text.slice(lastIndex)}</Fragment>);
  }
  return parts;
}
