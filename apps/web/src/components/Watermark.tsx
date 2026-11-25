import { findWatermarkTemplate, genderLabel, type ExifMeta } from "@trailog/shared";
import { cn } from "@/lib/utils";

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
  /** 小尺寸预览（网格 / 设置页缩略图） */
  compact?: boolean;
  /** 极小尺寸（个人主页 44×58 的水印样片），统一缩小内边距与字号，避免文字被裁切 */
  micro?: boolean;
  className?: string;
}

/**
 * 自适应文字色：半透明浅白 + 一层柔和深色晕影。深色照片上是通透的白，
 * 浅色照片（雪地、天空、白墙）靠晕影拓出轮廓 —— 一套文字在两种场景下都清楚，
 * 不需要为「浅色 / 深色场景」各做一套模版。
 */
const SOFT_SHADOW = "0 0 3px rgba(0, 0, 0, 0.45), 0 1px 1px rgba(0, 0, 0, 0.32)";
/** 更轻的晕影，用在发丝线与极小字号上，避免糊成一块 */
const HAIR_SHADOW = "0 0 2px rgba(0, 0, 0, 0.4)";

/** 品牌名只出现在水印里一处，改文案时只改这里 */
const BRAND = "TRAILOG";

/**
 * 照片水印渲染层（REQ-124）。10 套模版的视觉全部参考徕卡 / 哈苏：
 * 极简留白、小字号细字重（font-light）、大字符间距（tracking）、单行短文案（品牌 + 机型 / 参数），
 * 文字落在右下 / 左下角并留安全边距，不再使用粗白边、色块徽章、斜角丝带这类装饰。
 *
 * 版式由共享包 WATERMARK_TEMPLATES 的 layout 决定，彼此差异明显：
 * 腰线（waistline）/ 双行参数（stacked）/ 极简单行（single）/ 竖排侧签（vertical）
 * / 电影字幕（cinema）/ 参数三联（triplet）/ 细线画框（hairline）/ 机身铭牌（plate）
 * / 机顶刻字（engraved）；none 不渲染。
 *
 * 可读性策略：浅色半透明白字（white/70~95）+ 一层柔和深色晕影，深色照片上是通透的白、
 * 浅色照片靠晕影拓出轮廓（同一个模版自适应两种场景）；电影字幕版另外压一层极淡的
 * 底部暗色渐变，幕布式的黑白对照。
 * 性别统一经 genderLabel 映射（male → 男 / female → 女），未设置时整段省略而不留占位。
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
  compact = false,
  micro = false,
  className,
}: WatermarkProps) {
  const definition = findWatermarkTemplate(template);
  if (!enabled || definition.layout === "none" || !username) return null;

  // 三档尺寸阶梯：micro（44×58 样片）/ compact（网格缩略图）/ 默认（详情页大图）
  const sz = <T,>(microValue: T, compactValue: T, value: T): T =>
    micro ? microValue : compact ? compactValue : value;

  const genderText = genderLabel(gender);
  const author = `@${username}`;
  // 署名行带上性别：@name · 男；未设置性别时保持只有 @name
  const signature = genderText ? `${author} · ${genderText}` : author;
  const place = [city, date].filter(Boolean).join(" · ");
  const cameraLine = [exif?.camera, exif?.lens].filter(Boolean).join(" ");
  const paramsLine = [
    exif?.iso && `ISO ${exif.iso}`,
    exif?.aperture,
    exif?.shutter,
    exif?.focalLength,
  ]
    .filter(Boolean)
    .join(" ");
  // 短文案：机型 + 参数（徕卡 / 哈苏的水印只写这一行）；缺 EXIF 时退回地名与日期，
  // 保证每套模版在任何照片上都有内容可渲染。
  const caption = [cameraLine, paramsLine].filter(Boolean).join(" · ") || place || (displayName ?? "");
  // 参数三联的一段：优先拍摄参数，没有就用机型，再退回地名日期
  const spec = paramsLine || cameraLine || place;
  const accentLine = `${definition.accent}80`;

  // 1. 腰线：右下角单行细字，上下各一条发丝线 —— 徕卡机背刻字的味道。
  if (definition.layout === "waistline") {
    return (
      <div
        className={cn(
          "pointer-events-none absolute z-10 flex flex-col items-end",
          sz("bottom-1 right-1", "bottom-3 right-3", "bottom-7 right-7"),
          className,
        )}
      >
        <span
          className={cn(
            "max-w-full truncate border-y border-solid font-light uppercase text-white/90",
            sz(
              "py-[1px] text-[3.5px] tracking-[0.2em]",
              "py-[3px] text-[6.5px] tracking-[0.3em]",
              "py-1.5 text-[10px] tracking-[0.4em]",
            ),
          )}
          style={{ borderColor: accentLine, textShadow: HAIR_SHADOW }}
        >
          {BRAND} · {signature}
        </span>
      </div>
    );
  }

  // 2. 上下双行参数式：上行机型与光圈 / 快门 / ISO，下行品牌与署名，右对齐堆叠。
  if (definition.layout === "stacked") {
    return (
      <div
        className={cn(
          "pointer-events-none absolute z-10 flex flex-col items-end",
          sz("bottom-1 right-1", "bottom-3 right-3", "bottom-7 right-7"),
          className,
        )}
      >
        <span
          className={cn(
            "max-w-full truncate font-light uppercase text-white/70",
            sz(
              "text-[3px] tracking-[0.16em]",
              "text-[5px] tracking-[0.24em]",
              "text-[8px] tracking-[0.3em]",
            ),
          )}
          style={{ textShadow: HAIR_SHADOW }}
        >
          {caption}
        </span>
        <span
          className={cn(
            "mt-px max-w-full truncate font-light uppercase text-white/95",
            sz(
              "text-[4.5px] tracking-[0.1em]",
              "text-[8px] tracking-[0.18em]",
              "text-[12px] tracking-[0.22em]",
            ),
          )}
          style={{ textShadow: SOFT_SHADOW }}
        >
          {BRAND} · {signature}
        </span>
      </div>
    );
  }

  // 3. 极简单行：左下角一行署名，无框无底衬，留白最大。
  if (definition.layout === "single") {
    return (
      <div
        className={cn(
          "pointer-events-none absolute z-10 max-w-[85%]",
          sz("bottom-1 left-1", "bottom-3 left-3", "bottom-7 left-7"),
          className,
        )}
      >
        <span
          className={cn(
            "block truncate font-light uppercase text-white/85",
            sz(
              "text-[4px] tracking-[0.14em]",
              "text-[7.5px] tracking-[0.24em]",
              "text-[11px] tracking-[0.34em]",
            ),
          )}
          style={{ textShadow: SOFT_SHADOW }}
        >
          {signature}
          <span className="ml-1 opacity-55">{BRAND}</span>
        </span>
      </div>
    );
  }

  // 4. 竖排侧签：左侧竖排的一行细字落款，像书脊上的签名。
  if (definition.layout === "vertical") {
    return (
      <div
        className={cn(
          "pointer-events-none absolute z-10 flex items-end",
          sz("bottom-1 left-1", "bottom-3 left-2", "bottom-8 left-6"),
          className,
        )}
      >
        <span
          className={cn(
            "whitespace-nowrap font-light text-white/85",
            sz(
              "text-[3.5px] tracking-[0.06em]",
              "text-[6px] tracking-[0.28em]",
              "text-[9px] tracking-[0.42em]",
            ),
          )}
          style={{ writingMode: "vertical-rl", textShadow: HAIR_SHADOW }}
        >
          {/* 极小样片（44×58）放不下「署名 + 品牌」，只留署名，避免竖排文字被裁切 */}
          {micro ? signature : `${signature} · ${BRAND}`}
        </span>
      </div>
    );
  }

  // 5. 电影黑白：底部居中的宽字距单行字幕，压一层极淡的暗色渐变把字托住。
  if (definition.layout === "cinema") {
    return (
      <div className={cn("pointer-events-none absolute inset-x-0 bottom-0 z-10", className)}>
        <span
          className={cn(
            "absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/45 via-black/12 to-transparent",
            sz("h-5", "h-12", "h-24"),
          )}
          aria-hidden
        />
        <div className={cn("relative flex justify-center", sz("px-1 pb-[2px]", "px-3 pb-2", "px-6 pb-4"))}>
          <span
            className={cn(
              "max-w-full truncate font-light uppercase text-white/90",
              sz(
                "text-[3.5px] tracking-[0.24em]",
                "text-[6px] tracking-[0.36em]",
                "text-[10px] tracking-[0.5em]",
              ),
            )}
            style={{ textShadow: HAIR_SHADOW }}
          >
            {signature} · {BRAND}
          </span>
        </div>
      </div>
    );
  }

  // 6. 参数三联：品牌 / 参数 / 署名三段，用发丝竖线分隔成同一行。
  if (definition.layout === "triplet") {
    return (
      <div
        className={cn(
          "pointer-events-none absolute z-10 flex justify-end",
          sz("bottom-1 right-1", "bottom-3 right-3", "bottom-7 right-7"),
          className,
        )}
      >
        <div
          className={cn(
            "flex max-w-full items-center font-light uppercase",
            sz("gap-1 text-[3px] tracking-[0.14em]", "gap-2 text-[5.5px] tracking-[0.22em]", "gap-3 text-[8.5px] tracking-[0.28em]"),
          )}
          style={{ textShadow: HAIR_SHADOW }}
        >
          <span className="shrink-0 text-white/70">{BRAND}</span>
          <span
            className={cn("truncate border-l border-solid text-white/80", sz("pl-1", "pl-2", "pl-3"))}
            style={{ borderColor: accentLine }}
          >
            {spec}
          </span>
          <span
            className={cn("shrink-0 truncate border-l border-solid text-white/95", sz("pl-1", "pl-2", "pl-3"))}
            style={{ borderColor: accentLine }}
          >
            {signature}
          </span>
        </div>
      </div>
    );
  }

  // 7. 细线画框：内缩一根发丝细线框（1px，不是粗白边），框内右下角只留一行小字。
  if (definition.layout === "hairline") {
    return (
      <div
        className={cn("pointer-events-none absolute z-10", sz("inset-1", "inset-2", "inset-6"), className)}
      >
        <span
          className="absolute inset-0 border border-solid"
          style={{ borderColor: `${definition.accent}59` }}
          aria-hidden
        />
        <span
          className={cn(
            "absolute truncate font-light uppercase text-white/85",
            sz(
              "bottom-[2px] right-[2px] text-[3px] tracking-[0.18em]",
              "bottom-1 right-1 text-[5px] tracking-[0.24em]",
              "bottom-2.5 right-3 text-[8px] tracking-[0.32em]",
            ),
          )}
          style={{ textShadow: HAIR_SHADOW }}
        >
          {signature}
        </span>
      </div>
    );
  }

  // 8. 机身铭牌：左上角两行铭牌小字 —— 品牌在上，署名与性别在下。
  if (definition.layout === "plate") {
    return (
      <div
        className={cn(
          "pointer-events-none absolute z-10 flex max-w-[70%] flex-col items-start",
          sz("left-1 top-1", "left-3 top-3", "left-7 top-7"),
          className,
        )}
      >
        <span
          className={cn(
            "truncate font-light uppercase text-white/65",
            sz(
              "text-[3px] tracking-[0.26em]",
              "text-[5px] tracking-[0.4em]",
              "text-[8px] tracking-[0.55em]",
            ),
          )}
          style={{ textShadow: HAIR_SHADOW }}
        >
          {BRAND}
        </span>
        <span
          className={cn(
            "mt-px truncate font-light text-white/95",
            sz(
              "text-[4px] tracking-[0.12em]",
              "text-[7.5px] tracking-[0.2em]",
              "text-[11px] tracking-[0.26em]",
            ),
          )}
          style={{ textShadow: SOFT_SHADOW }}
        >
          {signature}
        </span>
      </div>
    );
  }

  // 9. 机顶刻字：顶部居中的等宽刻字 + 一条发丝短线，像相机机顶的铭文。
  return (
    <div
      className={cn(
        "pointer-events-none absolute inset-x-0 z-10 flex flex-col items-center",
        sz("top-1", "top-2", "top-6"),
        className,
      )}
    >
      <span
        className={cn(
          "max-w-[80%] truncate font-mono uppercase text-white/85",
          sz(
            "text-[3px] tracking-[0.12em]",
            "text-[5px] tracking-[0.2em]",
            "text-[8px] tracking-[0.3em]",
          ),
        )}
        style={{ textShadow: HAIR_SHADOW }}
      >
        {BRAND} · {signature}
      </span>
      <span
        className={cn("mt-[2px] block border-t border-solid", sz("w-6", "w-12", "w-28"))}
        style={{ borderColor: accentLine }}
        aria-hidden
      />
    </div>
  );
}
