import { genderLabel, type ExifMeta } from "@trailog/shared";
import { cn } from "@/lib/utils";

interface WatermarkProps {
  template: string;
  enabled?: boolean;
  username: string;
  displayName?: string;
  /** 作者性别：male → 男、female → 女；未设置（空串）时水印整段省略性别 */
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
 * 系统水印模版渲染层。所有模版都绘制在图片上方，
 * 不改动原图；用户可在个人设置中选择模版并开关。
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
  if (!enabled || template === "none" || !username) return null;

  // 性别一律经 genderLabel 映射：未设置或脏值得到空串，水印跳过性别而不渲染占位、也不报错
  const genderText = genderLabel(gender);
  const location = [city, date].filter(Boolean).join(" · ");
  const camera = [exif?.camera, exif?.lens].filter(Boolean).join(" · ");
  const params = [exif?.iso && `ISO ${exif.iso}`, exif?.aperture, exif?.shutter, exif?.focalLength]
    .filter(Boolean)
    .join("  ");
  const author = `@${username}`;
  // 署名行带上性别：@name · 男；未设置性别时保持只有 @name
  const signature = genderText ? `${author} · ${genderText}` : author;

  if (template === "classic") {
    return (
      <div className={cn("pointer-events-none absolute inset-x-0 bottom-0 z-10", className)}>
        <div
          className={cn(
            "bg-gradient-to-t from-black/70 via-black/25 to-transparent",
            micro ? "px-1.5 pb-1 pt-3" : "px-4 pb-3.5 pt-12",
          )}
        >
          <div className={cn("flex items-end justify-between", micro ? "gap-1" : "gap-3")}>
            <div className="min-w-0">
              <p
                className={cn(
                  "display truncate font-medium leading-tight text-[#F4E9D8] drop-shadow",
                  micro ? "text-[6px]" : compact ? "text-xs" : "text-lg",
                )}
              >
                {location || displayName || author}
              </p>
              <p
                className={cn(
                  "mt-1 truncate font-medium uppercase text-[#F4E9D8]/80",
                  micro ? "text-[4px] tracking-[0.08em]" : compact ? "text-[7px] tracking-[0.22em]" : "text-[10px] tracking-[0.22em]",
                )}
              >
                {`${signature} · TRAILOG`}
              </p>
            </div>
            {!compact && (
              <span className="display shrink-0 rounded-full border border-[#F4E9D8]/40 px-2.5 py-1 text-[10px] tracking-[0.18em] text-[#F4E9D8]/90">
                行迹
              </span>
            )}
          </div>
        </div>
      </div>
    );
  }

  if (template === "minimal") {
    return (
      <div
        className={cn(
          "pointer-events-none absolute z-10 flex items-center rounded-full bg-black/25 text-white backdrop-blur-sm",
          micro
            ? "bottom-1 right-1 gap-0.5 px-1 py-0.5 text-[5px]"
            : cn("bottom-3 right-3 gap-1.5 px-2.5 py-1", compact ? "text-[8px]" : "text-[11px]"),
          className,
        )}
      >
        <span className={cn("rounded-full bg-white/80", micro ? "h-0.5 w-0.5" : "h-1 w-1")} />
        <span className="font-medium tracking-wide">{signature}</span>
      </div>
    );
  }

  if (template === "film") {
    return (
      <div className={cn("pointer-events-none absolute inset-x-0 bottom-0 z-10", className)}>
        <div
          className={cn(
            "border-t border-[#E8C547]/40 bg-black/80 backdrop-blur-[2px]",
            micro ? "px-1 py-0.5" : "px-3 py-2",
          )}
        >
          <div className={cn("flex items-center justify-between", micro ? "gap-1" : "gap-3")}>
            <div className={cn("flex min-w-0 items-center", micro ? "gap-1" : "gap-2")}>
              <span className={cn("shrink-0 rounded-full bg-[#E8C547]", micro ? "h-1 w-1" : "h-2 w-2")} />
              <span
                className={cn(
                  "truncate font-medium uppercase text-[#E8C547]",
                  micro ? "text-[4.5px] tracking-[0.08em]" : compact ? "text-[7px] tracking-[0.18em]" : "text-[10px] tracking-[0.18em]",
                )}
              >
                {signature}
              </span>
            </div>
            {!micro && (
              <span
                className={cn(
                  "truncate text-white/65",
                  compact ? "text-[7px]" : "text-[9px] tracking-wide",
                )}
              >
                {[camera, params].filter(Boolean).join("  ·  ") || "TRAILOG FILM 400"}
              </span>
            )}
          </div>
        </div>
      </div>
    );
  }

  if (template === "badge") {
    return (
      <div
        className={cn(
          "pointer-events-none absolute z-10 flex flex-col items-center",
          micro ? "left-1 top-1" : "left-3 top-3",
          className,
        )}
      >
        <div
          className={cn(
            "flex items-center justify-center rounded-full border border-white/25 bg-[#171614]/85 text-center font-semibold text-[#f3f1ec] shadow-lg backdrop-blur-sm",
            micro ? "h-5 w-5" : compact ? "h-8 w-8" : "h-16 w-16",
          )}
        >
          <div className="leading-none">
            <div className={cn("display", micro ? "text-[5px]" : compact ? "text-[9px]" : "text-lg")}>行迹</div>
            {!compact && (
              <div className="mt-1 text-[7px] uppercase tracking-[0.2em] text-white/80">
                TRAILOG
              </div>
            )}
          </div>
        </div>
        <span
          className={cn(
            "truncate rounded-full bg-black/30 text-white backdrop-blur-sm",
            micro
              ? "mt-0.5 max-w-[40px] px-1 py-0 text-[4px]"
              : cn("mt-1 max-w-[120px] px-2 py-0.5", compact ? "text-[7px]" : "text-[10px]"),
          )}
        >
          {signature}
        </span>
      </div>
    );
  }

  return null;
}
