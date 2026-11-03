import type { ExifMeta } from "@trailog/shared";
import { cn } from "@/lib/utils";

interface WatermarkProps {
  template: string;
  enabled?: boolean;
  username: string;
  displayName?: string;
  city?: string;
  date?: string;
  exif?: ExifMeta;
  /** 小尺寸预览（网格 / 设置页缩略图） */
  compact?: boolean;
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
  city,
  date,
  exif,
  compact = false,
  className,
}: WatermarkProps) {
  if (!enabled || template === "none" || !username) return null;

  const location = [city, date].filter(Boolean).join(" · ");
  const camera = [exif?.camera, exif?.lens].filter(Boolean).join(" · ");
  const params = [exif?.iso && `ISO ${exif.iso}`, exif?.aperture, exif?.shutter, exif?.focalLength]
    .filter(Boolean)
    .join("  ");
  const author = `@${username}`;

  if (template === "classic") {
    return (
      <div className={cn("pointer-events-none absolute inset-x-0 bottom-0 z-10", className)}>
        <div className="bg-gradient-to-t from-black/70 via-black/25 to-transparent px-4 pb-3.5 pt-12">
          <div className="flex items-end justify-between gap-3">
            <div className="min-w-0">
              <p
                className={cn(
                  "display truncate font-medium leading-tight text-[#F4E9D8] drop-shadow",
                  compact ? "text-xs" : "text-lg",
                )}
              >
                {location || displayName || author}
              </p>
              <p
                className={cn(
                  "mt-1 truncate font-medium uppercase tracking-[0.22em] text-[#F4E9D8]/80",
                  compact ? "text-[7px]" : "text-[10px]",
                )}
              >
                {author} · TRAILOG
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
          "pointer-events-none absolute bottom-3 right-3 z-10 flex items-center gap-1.5 rounded-full bg-black/25 px-2.5 py-1 text-white backdrop-blur-sm",
          compact ? "text-[8px]" : "text-[11px]",
          className,
        )}
      >
        <span className="h-1 w-1 rounded-full bg-white/80" />
        <span className="font-medium tracking-wide">{author}</span>
      </div>
    );
  }

  if (template === "film") {
    return (
      <div className={cn("pointer-events-none absolute inset-x-0 bottom-0 z-10", className)}>
        <div className="border-t border-[#E8C547]/40 bg-black/80 px-3 py-2 backdrop-blur-[2px]">
          <div className="flex items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-2">
              <span className="h-2 w-2 shrink-0 rounded-full bg-[#E8C547]" />
              <span
                className={cn(
                  "truncate font-medium uppercase tracking-[0.18em] text-[#E8C547]",
                  compact ? "text-[7px]" : "text-[10px]",
                )}
              >
                {author}
              </span>
            </div>
            <span
              className={cn(
                "truncate text-white/65",
                compact ? "text-[7px]" : "text-[9px] tracking-wide",
              )}
            >
              {[camera, params].filter(Boolean).join("  ·  ") || "TRAILOG FILM 400"}
            </span>
          </div>
        </div>
      </div>
    );
  }

  if (template === "badge") {
    return (
      <div
        className={cn(
          "pointer-events-none absolute left-3 top-3 z-10 flex flex-col items-center",
          className,
        )}
      >
        <div
          className={cn(
            "flex items-center justify-center rounded-full border border-white/60 bg-[#E4572E]/90 text-center font-semibold text-white shadow-lg backdrop-blur-sm",
            compact ? "h-8 w-8" : "h-16 w-16",
          )}
        >
          <div className="leading-none">
            <div className={cn("display", compact ? "text-[9px]" : "text-lg")}>行迹</div>
            {!compact && (
              <div className="mt-1 text-[7px] uppercase tracking-[0.2em] text-white/80">
                TRAILOG
              </div>
            )}
          </div>
        </div>
        <span
          className={cn(
            "mt-1 max-w-[120px] truncate rounded-full bg-black/30 px-2 py-0.5 text-white backdrop-blur-sm",
            compact ? "text-[7px]" : "text-[10px]",
          )}
        >
          {author}
        </span>
      </div>
    );
  }

  return null;
}
