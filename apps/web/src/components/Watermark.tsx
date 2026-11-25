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
 * 经典白边（matte）/ 相机参数风（camera）/ 极简文字叠印（type）/ 性别徽章风（gender-badge）。
 * 所有版式都只叠加在图片上方，不改动原图；性别统一经 genderLabel 映射，
 * 未设置时跳过性别而不渲染占位。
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
