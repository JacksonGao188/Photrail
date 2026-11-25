import { findWatermarkTemplate, genderLabel, type ExifMeta } from "@trailog/shared";
import { cn } from "@/lib/utils";

/** 底片明暗：深色照片用模版的 ink，浅色照片用 inkOnLight（设置页预览可切换） */
export type WatermarkTone = "dark" | "light";

interface WatermarkProps {
  template: string;
  enabled?: boolean;
  username: string;
  displayName?: string;
  /** 作者性别：male → 男、female → 女；未设置（空串）时水印省略性别 */
  gender?: string;
  city?: string;
  date?: string;
  exif?: ExifMeta;
  /** 照片明暗：深色底用 ink、浅色底用 inkOnLight，缺省按深色底 */
  tone?: WatermarkTone;
  /** 小尺寸预览（网格 / 设置页缩略图） */
  compact?: boolean;
  /** 极小尺寸（个人主页 44×58 的水印样片），只留机型与参数，避免文字被裁切 */
  micro?: boolean;
  className?: string;
}

/** 品牌名只出现在水印里一处，改文案时只改这里 */
const BRAND = "TRAILOG";

/**
 * 把 #RRGGBB 按透明度压下来：徕卡 / 哈苏的低对比全靠透明度和留白，
 * 不用任何 text-shadow / border / 色块，避免出现厚重阴影与描边。
 */
function withAlpha(hex: string, alpha: number): string {
  const value = Math.round(Math.min(Math.max(alpha, 0), 1) * 255)
    .toString(16)
    .padStart(2, "0");
  return /^#[0-9a-fA-F]{6}$/.test(hex) ? `${hex}${value}` : hex;
}

/** 徕卡系唯一的装饰：一枚很小的红点，全套只出现一次，克制不喧宾夺主 */
function Dot({ size, color }: { size: string; color: string }) {
  return (
    <span
      aria-hidden
      className="block shrink-0 rounded-full"
      style={{ width: size, height: size, background: color }}
    />
  );
}

/**
 * 照片水印渲染层（REQ-124）。模版按设计语言分成两组，逐套切换时视觉差异明显：
 *
 * 徕卡系（family=leica）：细体无衬线 / 衬线混排、极紧字距（0.02em 起）、
 * 左下角或右下角留白区，两行结构「机型 + 光圈 / 快门 / ISO」，排版可选一枚克制红点，
 * 版式取 WatermarkLayout 的 leica-* 一族，逐套互不重复。
 *
 * 哈苏系（family=hasselblad）：居中或右下的极简排版、细分隔线（1px 发丝线）、
 * 大写字母宽字距（0.2em 以上）、参数用斜杠分隔、整体低对比（白 80% / 黑 60%），
 * 版式取 WatermarkLayout 的 hasselblad-* 一族，逐套互不重复。
 *
 * 三级字号层级贯穿所有版式：机型 > 参数 > 版权；性别统一经 genderLabel 映射
 * （male → 男 / female → 女），未设置时整段省略而不留占位。
 */
export function Watermark({
  template,
  enabled = true,
  username,
  displayName,
  gender,
  city,
  date,
  exif,
  tone = "dark",
  compact = false,
  micro = false,
  className,
}: WatermarkProps) {
  const definition = findWatermarkTemplate(template);
  if (!enabled || definition.layout === "none" || !username) return null;

  // 三档尺寸：micro（44×58 样片）/ compact（信息流与设置页缩略图）/ 默认（详情页大图）
  const sz = <T,>(microValue: T, compactValue: T, value: T): T =>
    micro ? microValue : compact ? compactValue : value;

  const leica = definition.family === "leica";
  const ink = tone === "light" ? definition.inkOnLight : definition.ink;

  // 三级字色：机型最实、参数次之、版权最淡。哈苏系整体压到 80% / 60% 的低对比，
  // 徕卡系略高一点（细字重在小图上容易被吃掉）；两者都不用阴影 / 描边来提亮。
  const inkModel = withAlpha(ink, leica ? 0.94 : 0.8);
  const inkParams = withAlpha(ink, leica ? 0.7 : 0.6);
  const inkCopy = withAlpha(ink, leica ? 0.5 : 0.42);
  const rule = withAlpha(definition.accent, leica ? 0.5 : 0.32);
  const dot = withAlpha(definition.accent, 0.9);

  // 内容三级：机型 > 参数（光圈 / 快门 / ISO）> 版权（含 gender，中文由 genderLabel 映射）
  const genderText = genderLabel(gender);
  const author = `@${username}`;
  const year =
    ((exif?.dateTaken || date || "").match(/\d{4}/) ?? [String(new Date().getFullYear())])[0];
  const model = (exif?.camera || displayName || BRAND).trim();
  const copyright = `© ${year} ${author}${genderText ? ` · ${genderText}` : ""}`;
  // 参数：徕卡用中点分隔（镜头 · 光圈 · 快门 · ISO），哈苏用斜杠分隔；
  // 照片没有 EXIF 时退回地名与日期，任何照片上都有内容可渲染。
  const spec = [exif?.focalLength, exif?.aperture, exif?.shutter, exif?.iso && `ISO ${exif.iso}`]
    .map((part) => (part ?? "").trim())
    .filter(Boolean);
  const place = [city, date].filter(Boolean).join(leica ? " · " : " / ");
  const params = spec.length ? spec.join(leica ? " · " : " / ") : place;

  // 三级字号：机型 > 参数 > 版权；micro 档整体缩一号，缩略图里才不会糊成一块
  const sizeModel = sz("text-[3.5px]", "text-[6.5px]", "text-[13px]");
  const sizeParams = sz("text-[2.75px]", "text-[4.75px]", "text-[9px]");
  const sizeCopy = sz("text-[2.5px]", "text-[4px]", "text-[7px]");
  const lineGap = sz("mt-[1px]", "mt-[2px]", "mt-1");
  // 徕卡：极紧字距；哈苏：大写 + 字距拉到 0.2em 以上
  const trackModel = leica
    ? "tracking-[0.02em]"
    : sz("tracking-[0.2em]", "tracking-[0.32em]", "tracking-[0.4em]");
  const trackParams = leica
    ? "tracking-[0.06em]"
    : sz("tracking-[0.16em]", "tracking-[0.26em]", "tracking-[0.34em]");
  const trackCopy = leica
    ? "tracking-[0.1em]"
    : sz("tracking-[0.18em]", "tracking-[0.28em]", "tracking-[0.36em]");
  // 留白区：两系都只占用左下 / 右下角，安全边距随尺寸档缩放
  const atBottomLeft = sz("bottom-1 left-1", "bottom-3 left-3", "bottom-7 left-7");
  const atBottomRight = sz("bottom-1 right-1", "bottom-3 right-3", "bottom-7 right-7");
  const dotSize = sz("1px", "2.5px", "4px");

  // 1. 徕卡 · 落款：左下角三行，机型前一枚红点，参数是衬线斜体（无衬线 / 衬线混排）。
  if (definition.layout === "leica-signature") {
    return (
      <div
        className={cn(
          "pointer-events-none absolute z-10 flex max-w-[80%] flex-col items-start",
          atBottomLeft,
          className,
        )}
      >
        <span className={cn("flex max-w-full items-center truncate", sz("gap-[1px]", "gap-1", "gap-1.5"))}>
          <Dot size={dotSize} color={dot} />
          <span
            className={cn("truncate font-light uppercase", sizeModel, trackModel)}
            style={{ color: inkModel }}
          >
            {model}
          </span>
        </span>
        {params && (
          <span
            className={cn(lineGap, "max-w-full truncate font-serif italic", sizeParams, trackParams)}
            style={{ color: inkParams }}
          >
            {params}
          </span>
        )}
        {!micro && (
          <span
            className={cn(lineGap, "max-w-full truncate font-light", sizeCopy, trackCopy)}
            style={{ color: inkCopy }}
          >
            {copyright}
          </span>
        )}
      </div>
    );
  }

  // 2. 徕卡 · 刻线：右下角，衬线机型在上、一条发丝刻线居中、等宽参数与版权在下。
  if (definition.layout === "leica-rule") {
    return (
      <div
        className={cn(
          "pointer-events-none absolute z-10 flex max-w-[80%] flex-col items-end",
          atBottomRight,
          className,
        )}
      >
        <span
          className={cn("max-w-full truncate font-serif uppercase", sizeModel, trackModel)}
          style={{ color: inkModel }}
        >
          {model}
        </span>
        <span
          aria-hidden
          className={cn("block w-full border-t border-solid", sz("mt-[1px]", "mt-1", "mt-1.5"))}
          style={{ borderColor: rule }}
        />
        {params && (
          <span
            className={cn(lineGap, "max-w-full truncate font-mono", sizeParams, trackParams)}
            style={{ color: inkParams }}
          >
            {params}
          </span>
        )}
        {!micro && (
          <span
            className={cn(lineGap, "max-w-full truncate font-mono uppercase", sizeCopy, trackCopy)}
            style={{ color: inkCopy }}
          >
            {copyright}
          </span>
        )}
      </div>
    );
  }

  // 3. 徕卡 · 素白：左下角两行，无红点、无线条，机型字号最大、字距压到最紧。
  if (definition.layout === "leica-plain") {
    return (
      <div
        className={cn(
          "pointer-events-none absolute z-10 flex max-w-[80%] flex-col items-start",
          atBottomLeft,
          className,
        )}
      >
        <span
          className={cn(
            "max-w-full truncate font-light uppercase tracking-[-0.01em]",
            sz("text-[4px]", "text-[7.5px]", "text-[15px]"),
          )}
          style={{ color: inkModel }}
        >
          {model}
        </span>
        {params && (
          <span
            className={cn(lineGap, "max-w-full truncate font-light", sizeParams, "tracking-[0.02em]")}
            style={{ color: inkParams }}
          >
            {params}
          </span>
        )}
        {!micro && (
          <span
            className={cn(lineGap, "max-w-full truncate font-light", sizeCopy, "tracking-[0.04em]")}
            style={{ color: inkCopy }}
          >
            {copyright}
          </span>
        )}
      </div>
    );
  }

  // 4. 徕卡 · 侧签：左侧竖排三列（机型 / 参数 / 版权），底部一枚小红点。
  if (definition.layout === "leica-side") {
    return (
      <div
        className={cn(
          "pointer-events-none absolute z-10 flex items-end",
          sz("bottom-1 left-1 gap-[1px]", "bottom-3 left-2 gap-1", "bottom-8 left-5 gap-2"),
          className,
        )}
      >
        <span
          className={cn("whitespace-nowrap font-light uppercase", sizeModel, "tracking-[0.04em]")}
          style={{ writingMode: "vertical-rl", color: inkModel }}
        >
          {model}
        </span>
        {!micro && params && (
          <span
            className={cn("whitespace-nowrap font-serif italic", sizeParams, "tracking-[0.08em]")}
            style={{ writingMode: "vertical-rl", color: inkParams }}
          >
            {params}
          </span>
        )}
        {!micro && (
          <span
            className={cn("whitespace-nowrap font-light", sizeCopy, "tracking-[0.1em]")}
            style={{ writingMode: "vertical-rl", color: inkCopy }}
          >
            {copyright}
          </span>
        )}
        <Dot size={dotSize} color={dot} />
      </div>
    );
  }

  // 5. 徕卡 · 夹签：左下角，机型与参数左右分列，被上下两条发丝线夹住。
  if (definition.layout === "leica-bracket") {
    return (
      <div
        className={cn(
          "pointer-events-none absolute z-10 flex flex-col",
          atBottomLeft,
          sz("w-[64%]", "w-[70%]", "w-[62%]"),
          className,
        )}
      >
        <span aria-hidden className="block w-full border-t border-solid" style={{ borderColor: rule }} />
        <span
          className={cn(
            "flex w-full items-baseline justify-between",
            sz("gap-1 py-px", "gap-2 py-[2px]", "gap-3 py-1"),
          )}
        >
          <span
            className={cn("min-w-0 truncate font-light uppercase", sizeModel, trackModel)}
            style={{ color: inkModel }}
          >
            {model}
          </span>
          {params && (
            <span
              className={cn("min-w-0 truncate text-right font-mono", sizeParams, trackParams)}
              style={{ color: inkParams }}
            >
              {params}
            </span>
          )}
        </span>
        <span aria-hidden className="block w-full border-t border-solid" style={{ borderColor: rule }} />
        {!micro && (
          <span
            className={cn(
              "self-start font-light",
              sz("mt-[1px]", "mt-[2px]", "mt-1"),
              sizeCopy,
              trackCopy,
            )}
            style={{ color: inkCopy }}
          >
            {copyright}
          </span>
        )}
      </div>
    );
  }

  // 6. 哈苏 · 中轴：底部居中，大写机型 / 一条细分隔线 / 斜杠参数 / 版权。
  if (definition.layout === "hasselblad-center") {
    return (
      <div
        className={cn(
          "pointer-events-none absolute inset-x-0 z-10 flex flex-col items-center",
          sz("bottom-1", "bottom-3", "bottom-6"),
          className,
        )}
      >
        <span
          className={cn("max-w-[86%] truncate font-light uppercase", sizeModel, trackModel)}
          style={{ color: inkModel }}
        >
          {model}
        </span>
        <span
          aria-hidden
          className={cn(
            "block border-t border-solid",
            sz("mt-[1px] w-3", "mt-[2px] w-8", "mt-1.5 w-16"),
          )}
          style={{ borderColor: rule }}
        />
        {params && (
          <span
            className={cn(lineGap, "max-w-[86%] truncate font-light uppercase", sizeParams, trackParams)}
            style={{ color: inkParams }}
          >
            {params}
          </span>
        )}
        {!micro && (
          <span
            className={cn(lineGap, "max-w-[86%] truncate font-light uppercase", sizeCopy, trackCopy)}
            style={{ color: inkCopy }}
          >
            {copyright}
          </span>
        )}
      </div>
    );
  }

  // 7. 哈苏 · 右下：右对齐三行，不加任何分隔线，最克制的一版。
  if (definition.layout === "hasselblad-corner") {
    return (
      <div
        className={cn(
          "pointer-events-none absolute z-10 flex max-w-[80%] flex-col items-end",
          atBottomRight,
          className,
        )}
      >
        <span
          className={cn("max-w-full truncate font-light uppercase", sizeModel, trackModel)}
          style={{ color: inkModel }}
        >
          {model}
        </span>
        {params && (
          <span
            className={cn(lineGap, "max-w-full truncate font-light uppercase", sizeParams, trackParams)}
            style={{ color: inkParams }}
          >
            {params}
          </span>
        )}
        {!micro && (
          <span
            className={cn(lineGap, "max-w-full truncate font-light uppercase", sizeCopy, trackCopy)}
            style={{ color: inkCopy }}
          >
            {copyright}
          </span>
        )}
      </div>
    );
  }

  // 8. 哈苏 · 铭条：左下角，文字左侧一条竖向细分隔线。
  if (definition.layout === "hasselblad-rail") {
    return (
      <div
        className={cn(
          "pointer-events-none absolute z-10 flex max-w-[80%] flex-col items-start border-l border-solid",
          atBottomLeft,
          sz("pl-[2px]", "pl-1.5", "pl-3"),
          className,
        )}
        style={{ borderColor: rule }}
      >
        <span
          className={cn("max-w-full truncate font-light uppercase", sizeModel, trackModel)}
          style={{ color: inkModel }}
        >
          {model}
        </span>
        {params && (
          <span
            className={cn(lineGap, "max-w-full truncate font-light uppercase", sizeParams, trackParams)}
            style={{ color: inkParams }}
          >
            {params}
          </span>
        )}
        {!micro && (
          <span
            className={cn(lineGap, "max-w-full truncate font-light uppercase", sizeCopy, trackCopy)}
            style={{ color: inkCopy }}
          >
            {copyright}
          </span>
        )}
      </div>
    );
  }

  // 9. 哈苏 · 单行：底部居中一行，机型与参数全部用斜杠串起，版权收窄一号。徕卡系是
  //    「机型 + 参数」两行结构，这里刻意只留一行，和徕卡系的排版彻底区分开。
  if (definition.layout === "hasselblad-inline") {
    return (
      <div
        className={cn(
          "pointer-events-none absolute inset-x-0 z-10 flex justify-center",
          sz("bottom-1", "bottom-3", "bottom-6"),
          className,
        )}
      >
        <span
          className={cn(
            "flex max-w-[92%] items-baseline uppercase",
            sz("gap-[2px]", "gap-1", "gap-1.5"),
            sizeParams,
            trackParams,
          )}
          style={{ color: inkParams }}
        >
          <span className={cn("shrink-0", sizeModel, trackModel)} style={{ color: inkModel }}>
            {model}
          </span>
          {params && (
            <>
              <span aria-hidden className="shrink-0 opacity-60">/</span>
              <span className="min-w-0 truncate">{params}</span>
            </>
          )}
          {!micro && (
            <>
              <span aria-hidden className="shrink-0 opacity-60">/</span>
              <span className={cn("shrink-0", sizeCopy, trackCopy)} style={{ color: inkCopy }}>
                {copyright}
              </span>
            </>
          )}
        </span>
      </div>
    );
  }

  // 10. 哈苏 · 分栏：右下角，机型与参数被一条竖向细线分成两栏，版权在下方。
  if (definition.layout === "hasselblad-pair") {
    return (
      <div
        className={cn(
          "pointer-events-none absolute z-10 flex max-w-[86%] flex-col items-end",
          atBottomRight,
          className,
        )}
      >
        <span className={cn("flex max-w-full items-center", sz("gap-1", "gap-1.5", "gap-2.5"))}>
          <span
            className={cn("min-w-0 truncate font-light uppercase", sizeModel, trackModel)}
            style={{ color: inkModel }}
          >
            {model}
          </span>
          <span
            aria-hidden
            className={cn("block shrink-0 self-stretch border-l border-solid", sz("h-[3px]", "h-3", "h-5"))}
            style={{ borderColor: rule }}
          />
          {params && (
            <span
              className={cn("min-w-0 truncate font-light uppercase", sizeParams, trackParams)}
              style={{ color: inkParams }}
            >
              {params}
            </span>
          )}
        </span>
        {!micro && (
          <span
            className={cn(lineGap, "max-w-full truncate font-light uppercase", sizeCopy, trackCopy)}
            style={{ color: inkCopy }}
          >
            {copyright}
          </span>
        )}
      </div>
    );
  }

  // 11. 徕卡 · 画框：四边内嵌一条发丝细框，机型与参数落在框内左下角（版权给画框让位）。
  if (definition.layout === "leica-frame") {
    return (
      <div className={cn("pointer-events-none absolute inset-0 z-10", className)}>
        <span
          aria-hidden
          className="absolute border border-solid"
          style={{ inset: sz(2, 6, 12), borderColor: rule }}
        />
        <div
          className={cn(
            "absolute flex max-w-[70%] flex-col items-start",
            sz("bottom-1 left-1", "bottom-3 left-3", "bottom-[14px] left-[14px]"),
          )}
        >
          <span
            className={cn("max-w-full truncate font-light uppercase", sizeModel, trackModel)}
            style={{ color: inkModel }}
          >
            {model}
          </span>
          {params && (
            <span
              className={cn(lineGap, "max-w-full truncate font-serif italic", sizeParams, trackParams)}
              style={{ color: inkParams }}
            >
              {params}
            </span>
          )}
        </div>
      </div>
    );
  }

  // 12. 徕卡 · 对角：机型与一枚红点在左上角，参数与版权在右下角，沿对角线呼应。
  if (definition.layout === "leica-diagonal") {
    return (
      <div className={cn("pointer-events-none absolute inset-0 z-10", className)}>
        <span
          className={cn(
            "absolute flex max-w-[62%] items-center",
            sz("left-1 top-1 gap-[1px]", "left-3 top-3 gap-1", "left-7 top-7 gap-1.5"),
          )}
        >
          <Dot size={dotSize} color={dot} />
          <span
            className={cn("truncate font-light uppercase", sizeModel, trackModel)}
            style={{ color: inkModel }}
          >
            {model}
          </span>
        </span>
        <span className={cn("absolute flex max-w-[70%] flex-col items-end", atBottomRight)}>
          {params && (
            <span
              className={cn("max-w-full truncate font-serif italic", sizeParams, trackParams)}
              style={{ color: inkParams }}
            >
              {params}
            </span>
          )}
          {!micro && (
            <span
              className={cn(lineGap, "max-w-full truncate font-light", sizeCopy, trackCopy)}
              style={{ color: inkCopy }}
            >
              {copyright}
            </span>
          )}
        </span>
      </div>
    );
  }

  // 13. 徕卡 · 等宽：左下角两行等宽字，参数收在方括号里，版权行首一道短横线。
  if (definition.layout === "leica-mono") {
    return (
      <div
        className={cn(
          "pointer-events-none absolute z-10 flex max-w-[80%] flex-col items-start",
          atBottomLeft,
          className,
        )}
      >
        <span
          className={cn("max-w-full truncate font-mono uppercase", sizeModel, "tracking-[0.08em]")}
          style={{ color: inkModel }}
        >
          {model}
        </span>
        {params && (
          <span
            className={cn(lineGap, "max-w-full truncate font-mono", sizeParams, "tracking-[0.06em]")}
            style={{ color: inkParams }}
          >
            {`[ ${params} ]`}
          </span>
        )}
        {!micro && (
          <span className={cn(lineGap, "flex max-w-full items-center", sz("gap-1", "gap-1.5", "gap-2"))}>
            <span
              aria-hidden
              className={cn("block shrink-0 border-t border-solid", sz("w-1", "w-2", "w-4"))}
              style={{ borderColor: rule }}
            />
            <span
              className={cn("truncate font-mono uppercase", sizeCopy, "tracking-[0.08em]")}
              style={{ color: inkCopy }}
            >
              {copyright}
            </span>
          </span>
        )}
      </div>
    );
  }

  // 14. 哈苏 · 双行：底部居中，机型 / 斜杠参数 / 一条横贯细线 / 版权，细线落在参数之后。
  if (definition.layout === "hasselblad-duo") {
    return (
      <div
        className={cn(
          "pointer-events-none absolute inset-x-0 z-10 flex flex-col items-center",
          sz("bottom-1 px-[16%]", "bottom-3 px-[14%]", "bottom-6 px-[12%]"),
          className,
        )}
      >
        <span
          className={cn("max-w-full truncate font-light uppercase", sizeModel, trackModel)}
          style={{ color: inkModel }}
        >
          {model}
        </span>
        {params && (
          <span
            className={cn(lineGap, "max-w-full truncate font-light uppercase", sizeParams, trackParams)}
            style={{ color: inkParams }}
          >
            {params}
          </span>
        )}
        <span
          aria-hidden
          className={cn("block w-full border-t border-solid", sz("mt-[1px]", "mt-1", "mt-1.5"))}
          style={{ borderColor: rule }}
        />
        {!micro && (
          <span
            className={cn(lineGap, "max-w-full truncate font-light uppercase", sizeCopy, trackCopy)}
            style={{ color: inkCopy }}
          >
            {copyright}
          </span>
        )}
      </div>
    );
  }

  // 15. 哈苏 · 索引：右下角右对齐，机型 / 参数 / 版权逐行列出，每行行首一枚小中点。
  if (definition.layout === "hasselblad-index") {
    const rowGap = sz("gap-[2px]", "gap-1", "gap-1.5");
    return (
      <div
        className={cn(
          "pointer-events-none absolute z-10 flex max-w-[80%] flex-col items-end",
          atBottomRight,
          className,
        )}
      >
        <span className={cn("flex max-w-full items-center", rowGap)}>
          <span aria-hidden className="shrink-0 opacity-60" style={{ color: inkParams }}>
            ·
          </span>
          <span
            className={cn("truncate font-light uppercase", sizeModel, trackModel)}
            style={{ color: inkModel }}
          >
            {model}
          </span>
        </span>
        {params && (
          <span className={cn(lineGap, "flex max-w-full items-center", rowGap)}>
            <span aria-hidden className="shrink-0 opacity-60" style={{ color: inkParams }}>
              ·
            </span>
            <span
              className={cn("truncate font-light uppercase", sizeParams, trackParams)}
              style={{ color: inkParams }}
            >
              {params}
            </span>
          </span>
        )}
        {!micro && (
          <span className={cn(lineGap, "flex max-w-full items-center", rowGap)}>
            <span aria-hidden className="shrink-0 opacity-60" style={{ color: inkCopy }}>
              ·
            </span>
            <span
              className={cn("truncate font-light uppercase", sizeCopy, trackCopy)}
              style={{ color: inkCopy }}
            >
              {copyright}
            </span>
          </span>
        )}
      </div>
    );
  }

  // 16. 徕卡 · 底栏：底部通栏一条发丝线，线上机型左对齐 / 参数右对齐，版权在线下右侧。
  if (definition.layout === "leica-footer") {
    return (
      <div
        className={cn(
          "pointer-events-none absolute z-10 flex flex-col",
          sz("inset-x-1 bottom-1", "inset-x-3 bottom-3", "inset-x-7 bottom-7"),
          className,
        )}
      >
        <span
          className={cn(
            "flex w-full items-baseline justify-between border-b border-solid",
            sz("gap-1 pb-[1px]", "gap-2 pb-[3px]", "gap-3 pb-1.5"),
          )}
          style={{ borderColor: rule }}
        >
          <span
            className={cn("min-w-0 truncate font-light uppercase", sizeModel, trackModel)}
            style={{ color: inkModel }}
          >
            {model}
          </span>
          {params && (
            <span
              className={cn("min-w-0 truncate text-right font-mono", sizeParams, trackParams)}
              style={{ color: inkParams }}
            >
              {params}
            </span>
          )}
        </span>
        {!micro && (
          <span
            className={cn("self-end font-light", sz("mt-[1px]", "mt-[2px]", "mt-1"), sizeCopy, trackCopy)}
            style={{ color: inkCopy }}
          >
            {copyright}
          </span>
        )}
      </div>
    );
  }

  // 17. 徕卡 · 角标：右上角两行（机型 / 参数）右对齐，右侧一根发丝竖线收边，省略版权。
  if (definition.layout === "leica-mark") {
    return (
      <div
        className={cn(
          "pointer-events-none absolute z-10 flex max-w-[70%] flex-col items-end border-r border-solid",
          sz("right-1 top-1 pr-[2px]", "right-3 top-3 pr-1.5", "right-7 top-7 pr-3"),
          className,
        )}
        style={{ borderColor: rule }}
      >
        <span
          className={cn("max-w-full truncate font-light uppercase", sizeModel, trackModel)}
          style={{ color: inkModel }}
        >
          {model}
        </span>
        {params && (
          <span
            className={cn(lineGap, "max-w-full truncate font-serif italic", sizeParams, trackParams)}
            style={{ color: inkParams }}
          >
            {params}
          </span>
        )}
      </div>
    );
  }

  // 18. 哈苏 · 细框：右下角一圈发丝细框，框内机型与斜杠参数上下两行。
  if (definition.layout === "hasselblad-box") {
    return (
      <div
        className={cn(
          "pointer-events-none absolute z-10 flex flex-col items-end border border-solid",
          sz("right-1 bottom-1 px-[2px] py-px", "right-3 bottom-3 px-1.5 py-1", "right-7 bottom-7 px-3 py-2"),
          className,
        )}
        style={{ borderColor: rule }}
      >
        <span
          className={cn("max-w-full truncate font-light uppercase", sizeModel, trackModel)}
          style={{ color: inkModel }}
        >
          {model}
        </span>
        {params && (
          <span
            className={cn(lineGap, "max-w-full truncate font-light uppercase", sizeParams, trackParams)}
            style={{ color: inkParams }}
          >
            {params}
          </span>
        )}
      </div>
    );
  }

  // 19. 哈苏 · 图注：底部居中两行，机型在上，参数与版权用斜杠连成一行（字号收小）。
  if (definition.layout === "hasselblad-caption") {
    return (
      <div
        className={cn(
          "pointer-events-none absolute inset-x-0 z-10 flex flex-col items-center",
          sz("bottom-1", "bottom-3", "bottom-6"),
          className,
        )}
      >
        <span
          className={cn("max-w-[86%] truncate font-light uppercase", sizeModel, trackModel)}
          style={{ color: inkModel }}
        >
          {model}
        </span>
        {(params || !micro) && (
          <span
            className={cn(
              lineGap,
              "flex max-w-[86%] items-baseline uppercase",
              sz("gap-[2px]", "gap-1", "gap-1.5"),
              sizeParams,
              trackParams,
            )}
            style={{ color: inkParams }}
          >
            {params && <span className="min-w-0 truncate">{params}</span>}
            {params && !micro && (
              <span aria-hidden className="shrink-0 opacity-60">
                /
              </span>
            )}
            {!micro && (
              <span className={cn("shrink-0 font-light", sizeCopy, trackCopy)} style={{ color: inkCopy }}>
                {copyright}
              </span>
            )}
          </span>
        )}
      </div>
    );
  }

  // 20. 哈苏 · 名录：左上角左对齐，机型在上，参数与版权逐行以一道短横线起头。
  if (definition.layout === "hasselblad-ledger") {
    const dash = (
      <span
        aria-hidden
        className={cn("block shrink-0 border-t border-solid", sz("w-1", "w-2", "w-3"))}
        style={{ borderColor: rule }}
      />
    );
    return (
      <div
        className={cn(
          "pointer-events-none absolute z-10 flex max-w-[80%] flex-col items-start",
          sz("left-1 top-1", "left-3 top-3", "left-7 top-7"),
          className,
        )}
      >
        <span
          className={cn("max-w-full truncate font-light uppercase", sizeModel, trackModel)}
          style={{ color: inkModel }}
        >
          {model}
        </span>
        {params && (
          <span
            className={cn(lineGap, "flex max-w-full items-center", sz("gap-1", "gap-1.5", "gap-2"))}
          >
            {dash}
            <span
              className={cn("truncate font-light uppercase", sizeParams, trackParams)}
              style={{ color: inkParams }}
            >
              {params}
            </span>
          </span>
        )}
        {!micro && (
          <span
            className={cn(lineGap, "flex max-w-full items-center", sz("gap-1", "gap-1.5", "gap-2"))}
          >
            {dash}
            <span
              className={cn("truncate font-light uppercase", sizeCopy, trackCopy)}
              style={{ color: inkCopy }}
            >
              {copyright}
            </span>
          </span>
        )}
      </div>
    );
  }

  // 「不添加水印」以及未来新增的未知版式都不渲染，保持照片原始构图。
  return null;
}
