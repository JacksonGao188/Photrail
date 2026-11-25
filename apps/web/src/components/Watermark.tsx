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
 * 照片水印渲染层（REQ-124）。模版风格由共享包 WATERMARK_TEMPLATES 的 layout 决定：
 * 经典白边（matte）/ 相机参数风（camera）/ 极简文字叠印（type）/ 性别徽章风（gender-badge）
 * / 明信片邮戳（postcard）/ 车票票根（ticket）/ 四角描边（corner-frame）/ 斜角丝带（ribbon）
 * / 取景器 HUD（hud）。
 * 所有版式都只叠加在图片上方，不改动原图；性别统一经 genderLabel 映射，
 * 未设置时跳过性别而不渲染占位。模版的 ink 是主文字 / 线条色，accent 只做强调色。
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

  const genderText = genderLabel(gender);
  const location = [city, date].filter(Boolean).join(" · ");
  const camera = [exif?.camera, exif?.lens].filter(Boolean).join(" · ");
  const params = [exif?.iso && `ISO ${exif.iso}`, exif?.aperture, exif?.shutter, exif?.focalLength]
    .filter(Boolean)
    .join("  ");
  const author = `@${username}`;
  // 署名行带上性别：@name · 男；未设置性别时保持只有 @name
  const signature = genderText ? `${author} · ${genderText}` : author;

  // 经典白边：卡纸边框 + 底边文字，边框宽度与底边内缩保持一致，避免文字压到画面上。
  if (definition.layout === "matte") {
    const frame = micro
      ? { border: "border-[3px]", bar: "inset-x-[3px] bottom-[3px] gap-1 px-[3px] py-[2px]", title: "text-[5px]", meta: "text-[3px]" }
      : compact
        ? { border: "border-[6px]", bar: "inset-x-[6px] bottom-[6px] gap-2 px-[5px] py-[3.5px]", title: "text-[8px]", meta: "text-[4.5px]" }
        : { border: "border-[14px]", bar: "inset-x-[14px] bottom-[14px] gap-3 px-3 py-2.5", title: "text-sm", meta: "text-[9px]" };
    return (
      <div className={cn("pointer-events-none absolute inset-0 z-10", className)}>
        <span className={cn("absolute inset-0 border-solid border-white", frame.border)} aria-hidden />
        <div
          className={cn(
            "absolute flex items-end justify-between bg-white/95 backdrop-blur-[1px]",
            frame.bar,
          )}
        >
          <span className={cn("display min-w-0 truncate font-medium leading-none text-[#1f1c18]", frame.title)}>
            {location || displayName || author}
          </span>
          <span
            className={cn(
              "shrink-0 font-medium uppercase leading-none tracking-[0.18em] text-[#6b6459]",
              frame.meta,
            )}
          >
            {signature}
          </span>
        </div>
      </div>
    );
  }

  // 相机参数风：底部信息条，左侧相机与拍摄参数，右侧带性别的署名。
  if (definition.layout === "camera") {
    return (
      <div className={cn("pointer-events-none absolute inset-x-0 bottom-0 z-10", className)}>
        <div
          className={cn(
            "border-t border-[#E8C547]/40 bg-black/80 backdrop-blur-[2px]",
            micro ? "px-1 py-0.5" : compact ? "px-2 py-1" : "px-3 py-2",
          )}
        >
          <div className={cn("flex items-center justify-between", micro ? "gap-1" : "gap-3")}>
            <div className={cn("flex min-w-0 items-center", micro ? "gap-1" : "gap-2")}>
              <span
                className={cn("shrink-0 rounded-full", micro ? "h-1 w-1" : "h-2 w-2")}
                style={{ background: definition.accent }}
              />
              <span
                className={cn(
                  "truncate font-medium uppercase text-[#E8C547]",
                  micro
                    ? "text-[4.5px] tracking-[0.08em]"
                    : compact
                      ? "text-[7px] tracking-[0.18em]"
                      : "text-[10px] tracking-[0.18em]",
                )}
              >
                {[camera, params].filter(Boolean).join("  ·  ") || "TRAILOG FILM 400"}
              </span>
            </div>
            <span
              className={cn(
                "shrink-0 truncate text-white/70",
                micro ? "text-[4px]" : compact ? "text-[7px]" : "text-[9px] tracking-wide",
              )}
            >
              {signature}
            </span>
          </div>
        </div>
      </div>
    );
  }

  // 极简文字叠印：画面右下角直接叠字，不加任何底衬，只靠字重与投影保证可读。
  if (definition.layout === "type") {
    return (
      <div
        className={cn(
          "pointer-events-none absolute z-10 flex flex-col items-end text-right",
          micro ? "bottom-1 right-1" : compact ? "bottom-2 right-2" : "bottom-5 right-5",
          className,
        )}
      >
        <span
          className={cn(
            "display max-w-full truncate font-medium leading-tight text-white drop-shadow-[0_1px_3px_rgba(0,0,0,0.55)]",
            micro ? "text-[5px]" : compact ? "text-[10px]" : "text-lg",
          )}
        >
          {displayName || location || author}
        </span>
        <span
          className={cn(
            "mt-0.5 max-w-full truncate font-medium uppercase text-white/85 drop-shadow-[0_1px_3px_rgba(0,0,0,0.55)]",
            micro ? "text-[3.5px] tracking-[0.1em]" : compact ? "text-[6px] tracking-[0.2em]" : "text-[10px] tracking-[0.24em]",
          )}
        >
          {signature}
        </span>
      </div>
    );
  }

  // 明信片邮戳：底部米色纸条 + 虚线撕口，左侧地名与日期，右侧带性别的署名，
  // 上方压一枚写着性别（男 / 女）的圆形邮戳 —— 像一张真的寄出去的明信片。
  if (definition.layout === "postcard") {
    const sizes = micro
      ? { pad: "px-1.5 py-1 pl-6", title: "text-[5px]", meta: "text-[3px]", stamp: "-top-2 left-1 h-4 w-4 border text-[5px]" }
      : compact
        ? { pad: "px-2.5 py-1.5 pl-9", title: "text-[8px]", meta: "text-[4.5px]", stamp: "-top-3 left-1.5 h-6 w-6 border-2 text-[7px]" }
        : { pad: "px-5 py-3 pl-16", title: "text-sm", meta: "text-[8px]", stamp: "-top-6 left-3 h-12 w-12 border-2 text-sm" };
    return (
      <div className={cn("pointer-events-none absolute inset-x-0 bottom-0 z-10", className)}>
        <div className={cn("relative flex items-end justify-between gap-2 bg-[#F7F2E7]/95 backdrop-blur-[1px]", sizes.pad)}>
          <span
            className="absolute inset-x-0 top-0 border-t border-dashed"
            style={{ borderColor: definition.accent }}
            aria-hidden
          />
          <div className="min-w-0">
            <span
              className={cn("display block truncate font-medium leading-none", sizes.title)}
              style={{ color: definition.ink }}
            >
              {location || "在路上"}
            </span>
            <span
              className={cn("mt-1 block truncate font-medium uppercase leading-none tracking-[0.18em]", sizes.meta)}
              style={{ color: definition.ink, opacity: 0.55 }}
            >
              POST CARD · {author}
            </span>
          </div>
          <span className={cn("shrink-0 truncate font-medium leading-none", sizes.meta)} style={{ color: definition.accent }}>
            {signature}
          </span>
          {genderText && (
            <span
              className={cn(
                "absolute flex items-center justify-center rounded-full border-dashed font-semibold leading-none",
                sizes.stamp,
              )}
              style={{ borderColor: definition.accent, color: definition.accent }}
            >
              {genderText}
            </span>
          )}
        </div>
      </div>
    );
  }

  // 车票票根：底部深色票据条，左侧烫印色小字 + 地名，右侧用虚线撕口分隔带性别的署名。
  if (definition.layout === "ticket") {
    const sizes = micro
      ? { pad: "px-1.5 py-1", title: "text-[4.5px]", meta: "text-[3px]", divider: "pl-1.5" }
      : compact
        ? { pad: "px-2.5 py-1.5", title: "text-[7px]", meta: "text-[4.5px]", divider: "pl-2" }
        : { pad: "px-4 py-2.5", title: "text-[10px]", meta: "text-[8px]", divider: "pl-3" };
    return (
      <div className={cn("pointer-events-none absolute inset-x-0 bottom-0 z-10", className)}>
        <div
          className={cn(
            "flex items-center justify-between gap-2 border-t border-dashed bg-[#0F1A16]/85 backdrop-blur-[2px]",
            sizes.pad,
          )}
          style={{ borderColor: definition.accent }}
        >
          <div className="flex min-w-0 items-baseline gap-1.5">
            <span
              className={cn("shrink-0 font-semibold uppercase leading-none tracking-[0.2em]", sizes.meta)}
              style={{ color: definition.accent }}
            >
              BOARDING
            </span>
            <span className={cn("truncate font-medium leading-none", sizes.title)} style={{ color: definition.ink }}>
              {location || "在路上"}
            </span>
          </div>
          <span
            className={cn("shrink-0 truncate border-l border-dashed font-medium leading-none", sizes.title, sizes.divider)}
            style={{ borderColor: definition.accent, color: definition.ink }}
          >
            {signature}
          </span>
        </div>
      </div>
    );
  }

  // 四角描边：只画四个 L 形直角与一行小字，不遮画面；文字带投影保证浅色照片上也能读。
  if (definition.layout === "corner-frame") {
    const sizes = micro
      ? { tl: "left-[3px] top-[3px]", tr: "right-[3px] top-[3px]", bl: "bottom-[3px] left-[3px]", br: "bottom-[3px] right-[3px]", arm: "h-2 w-2 border", text: "text-[3.5px] tracking-[0.1em]", textPos: "bottom-[5px] left-[5px]" }
      : compact
        ? { tl: "left-[6px] top-[6px]", tr: "right-[6px] top-[6px]", bl: "bottom-[6px] left-[6px]", br: "bottom-[6px] right-[6px]", arm: "h-4 w-4 border-[1.5px]", text: "text-[6px] tracking-[0.18em]", textPos: "bottom-[10px] left-[10px]" }
        : { tl: "left-4 top-4", tr: "right-4 top-4", bl: "bottom-4 left-4", br: "bottom-4 right-4", arm: "h-8 w-8 border-2", text: "text-[10px] tracking-[0.24em]", textPos: "bottom-7 left-7" };
    return (
      <div className={cn("pointer-events-none absolute inset-0 z-10", className)}>
        {([
          [sizes.tl, "border-l border-t"],
          [sizes.tr, "border-r border-t"],
          [sizes.bl, "border-b border-l"],
          [sizes.br, "border-b border-r"],
        ] as const).map(([pos, edges]) => (
          <span
            key={pos + edges}
            className={cn("absolute border-solid", pos, sizes.arm, edges)}
            style={{ borderColor: definition.accent }}
            aria-hidden
          />
        ))}
        <span
          className={cn(
            "absolute max-w-[70%] truncate font-medium uppercase drop-shadow-[0_1px_3px_rgba(0,0,0,0.6)]",
            sizes.text,
            sizes.textPos,
          )}
          style={{ color: definition.ink }}
        >
          {signature}
        </span>
      </div>
    );
  }

  // 斜角丝带：右上角斜拉一条丝带，把带性别的署名绣在带上，像颁奖 / 行李牌上的角标。
  if (definition.layout === "ribbon") {
    const sizes = micro
      ? { box: "h-10 w-10", band: "w-[170%] py-px text-[3.5px] tracking-[0.06em]" }
      : compact
        ? { box: "h-20 w-20", band: "w-[170%] py-[2px] text-[6px] tracking-[0.1em]" }
        : { box: "h-36 w-36", band: "w-[170%] py-1 text-[10px] tracking-[0.14em]" };
    return (
      <div className={cn("pointer-events-none absolute right-0 top-0 z-10 overflow-hidden", sizes.box, className)}>
        <span
          className={cn(
            "absolute left-0 top-1/2 -translate-x-[18%] -translate-y-1/2 -rotate-45 text-center font-semibold uppercase shadow-md",
            sizes.band,
          )}
          style={{ background: definition.accent, color: definition.ink }}
        >
          <span className="block truncate px-1">{signature}</span>
        </span>
      </div>
    );
  }

  // 取景器 HUD：四角取景刻度 + 底部等宽字体参数条，像相机取景器里的信息层。
  if (definition.layout === "hud") {
    const sizes = micro
      ? { inset: "m-[3px]", arm: "h-2 w-2 border", text: "text-[3.5px] tracking-[0.08em]", pad: "px-1 pb-1" }
      : compact
        ? { inset: "m-[6px]", arm: "h-3.5 w-3.5 border-[1.5px]", text: "text-[4.5px] tracking-[0.12em]", pad: "px-2 pb-1.5" }
        : { inset: "m-4", arm: "h-6 w-6 border-2", text: "text-[9px] tracking-[0.16em]", pad: "px-3 pb-3" };
    return (
      <div className={cn("pointer-events-none absolute inset-0 z-10", className)}>
        {([
          ["left-0 top-0", "border-l border-t"],
          ["right-0 top-0", "border-r border-t"],
          ["bottom-0 left-0", "border-b border-l"],
          ["bottom-0 right-0", "border-b border-r"],
        ] as const).map(([pos, edges]) => (
          <span
            key={pos + edges}
            className={cn("absolute border-solid", pos, sizes.inset, sizes.arm, edges)}
            style={{ borderColor: definition.accent }}
            aria-hidden
          />
        ))}
        <div className={cn("absolute inset-x-0 bottom-0 flex items-end justify-between gap-2", sizes.pad)}>
          <span
            className={cn("truncate font-mono uppercase drop-shadow-[0_1px_2px_rgba(0,0,0,0.75)]", sizes.text)}
            style={{ color: definition.ink }}
          >
            {[location, camera || params].filter(Boolean).join("  /  ") || "TRAILOG"}
          </span>
          <span
            className={cn("shrink-0 font-mono drop-shadow-[0_1px_2px_rgba(0,0,0,0.75)]", sizes.text)}
            style={{ color: definition.ink }}
          >
            {signature}
          </span>
        </div>
      </div>
    );
  }

  // 性别徽章风：圆形徽章直接展示性别（男 / 女），下方跟署名；未设置性别时用「行」兜底。
  return (
    <div
      className={cn(
        "pointer-events-none absolute z-10 flex flex-col items-start",
        micro ? "left-1 top-1" : compact ? "left-2 top-2" : "left-4 top-4",
        className,
      )}
    >
      <div
        className={cn(
          "flex flex-col items-center justify-center rounded-full text-center font-semibold text-white shadow-lg ring-1 ring-white/30",
          micro ? "h-4 w-4" : compact ? "h-9 w-9" : "h-16 w-16",
        )}
        style={{ background: definition.accent }}
      >
        <span className={cn("display leading-none", micro ? "text-[6px]" : compact ? "text-[11px]" : "text-xl")}>
          {genderText || "行"}
        </span>
        {!compact && !micro && (
          <span className="mt-1 text-[7px] uppercase tracking-[0.2em] text-white/85">TRAILOG</span>
        )}
      </div>
      <span
        className={cn(
          "mt-1 max-w-[120px] truncate rounded-full bg-black/35 text-white backdrop-blur-sm",
          micro ? "mt-0.5 max-w-[40px] px-1 py-0 text-[4px]" : compact ? "px-1.5 py-0.5 text-[7px]" : "px-2 py-0.5 text-[10px]",
        )}
      >
        {signature}
      </span>
    </div>
  );
}
