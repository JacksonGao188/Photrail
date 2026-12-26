import { useEffect, useRef } from "react";
import { Check } from "lucide-react";
import { useLocale } from "@/i18n/LocaleContext";
import type { MessageKey } from "@/i18n/LocaleContext";
import { cn, filterClass, gradientFor } from "@/lib/utils";
import { useWheelScroll } from "@/lib/useWheelScroll";

export type CoverVariant = "mini" | "tile" | "feed" | "wide";

export interface CoverTemplateDef {
  id: string;
  nameKey: MessageKey;
  hintKey: MessageKey;
}

/** 发布图文时可选的封面排版，类似小红书的「图文模版」。 */
export const COVER_TEMPLATES: CoverTemplateDef[] = [
  { id: "none", nameKey: "create.cover.name.none", hintKey: "create.cover.hint.none" },
  { id: "journal", nameKey: "create.cover.name.journal", hintKey: "create.cover.hint.journal" },
  { id: "postcard", nameKey: "create.cover.name.postcard", hintKey: "create.cover.hint.postcard" },
  { id: "film", nameKey: "create.cover.name.film", hintKey: "create.cover.hint.film" },
  { id: "headline", nameKey: "create.cover.name.headline", hintKey: "create.cover.hint.headline" },
  { id: "magazine", nameKey: "create.cover.name.magazine", hintKey: "create.cover.hint.magazine" },
  { id: "ticket", nameKey: "create.cover.name.ticket", hintKey: "create.cover.hint.ticket" },
  { id: "tape", nameKey: "create.cover.name.tape", hintKey: "create.cover.hint.tape" },
  { id: "quote", nameKey: "create.cover.name.quote", hintKey: "create.cover.hint.quote" },
  { id: "note", nameKey: "create.cover.name.note", hintKey: "create.cover.hint.note" },
  { id: "minimal", nameKey: "create.cover.name.minimal", hintKey: "create.cover.hint.minimal" },
];

export function isCoverTemplate(id: unknown): id is string {
  return typeof id === "string" && COVER_TEMPLATES.some((tpl) => tpl.id === id);
}

interface CoverOverlayProps {
  template?: string;
  title?: string;
  /** 纯文字随记的正文摘录，让封面不只是顶部一行标题 */
  body?: string;
  city?: string;
  date?: string;
  variant?: CoverVariant;
  /** 模版选择器里的迷你预览 */
  compact?: boolean;
  className?: string;
}

/**
 * 叠加在照片上的封面排版。只负责缩略图 / 信息流里的“封面感”，
 * 不写入原图，详情页仍然展示完整照片。
 */
export function CoverOverlay({
  template,
  title,
  body,
  city,
  date,
  variant = "tile",
  compact = false,
  className,
}: CoverOverlayProps) {
  const { t } = useLocale();
  const text = title?.trim();
  if (!text || !isCoverTemplate(template) || template === "none") return null;

  const large = !compact && (variant === "feed" || variant === "wide");
  const tiny = compact || variant === "mini";
  const location = city?.trim();
  const excerpt = body?.trim();

  const metaSize = compact ? "text-[4px]" : large ? "text-[8px]" : "text-[6px]";
  const titleSize = compact ? "text-[7px]" : large ? "text-[25px]" : "text-[13px]";
  const titleShadow = "drop-shadow-[0_1px_5px_rgba(0,0,0,0.45)]";

  if (template === "journal") {
    return (
      <div
        aria-hidden="true"
        className={cn(
          "pointer-events-none absolute inset-x-0 top-0 z-[5] bg-gradient-to-b from-black/75 via-black/30 to-transparent",
          compact ? "px-1.5 pb-5 pt-2" : large ? "px-6 pb-16 pt-6" : "px-3 pb-9 pt-3",
          className,
        )}
      >
        <div className="flex items-center gap-1.5">
          <span className={cn("h-px bg-white/60", compact ? "w-2" : large ? "w-6" : "w-4")} />
          <span className={cn("truncate font-medium uppercase tracking-[0.22em] text-white/70", metaSize)}>
            {location || "PHOTRAIL"}
          </span>
          {date && (
            <span className={cn("ml-auto shrink-0 font-medium tracking-[0.14em] text-white/45", metaSize)}>
              {date}
            </span>
          )}
        </div>
        <p
          className={cn(
            "display mt-1.5 line-clamp-2 font-semibold leading-[1.2] text-white",
            titleSize,
            titleShadow,
          )}
        >
          {text}
        </p>
        {excerpt && (
          <p
            className={cn(
              "mt-1.5 line-clamp-4 whitespace-pre-line leading-relaxed text-white/75",
              compact ? "text-[4px]" : large ? "text-[12px]" : "text-[7px]",
            )}
          >
            {excerpt}
          </p>
        )}
        <div className="mt-2 flex items-center gap-2">
          <span className={cn("h-[2px] rounded-full bg-white/80", compact ? "w-3" : large ? "w-8" : "w-5")} />
          <span className={cn("uppercase tracking-[0.24em] text-white/45", metaSize)}>Travel Note</span>
        </div>
      </div>
    );
  }

  if (template === "postcard") {
    return (
      <div
        aria-hidden="true"
        className={cn("pointer-events-none absolute inset-0 z-[5]", className)}
      >
        <span
          className={cn(
            "absolute rounded-[2px] border border-white/75 shadow-[inset_0_0_0_1px_rgba(0,0,0,0.05)]",
            compact ? "inset-1" : large ? "inset-4" : "inset-2",
          )}
        />
        <div
          className={cn(
            "absolute inset-x-0 top-0 flex items-start gap-2",
            compact ? "p-2" : large ? "p-7" : "p-4",
          )}
        >
          <div
            className={cn(
              "min-w-0 rounded-[3px] bg-[#fbfaf6]/95 text-[#1b1917] shadow-[0_3px_12px_rgba(0,0,0,0.18)] backdrop-blur-[2px]",
              excerpt ? "max-w-[80%]" : "max-w-[72%]",
              compact ? "px-1.5 py-1" : large ? "px-3.5 py-2.5" : "px-2.5 py-1.5",
            )}
          >
            <p
              className={cn(
                "line-clamp-2 font-medium leading-snug",
                compact ? "text-[7px]" : large ? "text-[16px]" : "text-[9px]",
              )}
            >
              {text}
            </p>
            {excerpt && (
              <p
                className={cn(
                  "mt-1 line-clamp-4 whitespace-pre-line leading-relaxed text-black/55",
                  compact ? "text-[3px]" : large ? "text-[10px]" : "text-[6px]",
                )}
              >
                {excerpt}
              </p>
            )}
            <p
              className={cn(
                "mt-0.5 truncate uppercase tracking-[0.2em] text-black/40",
                compact ? "text-[3px]" : large ? "text-[7px]" : "text-[5px]",
              )}
            >
              {location || "PHOTRAIL"}
              {date ? ` · ${date}` : ""}
            </p>
          </div>
          {!tiny && (
            <span
              className={cn(
                "ml-auto flex shrink-0 rotate-6 flex-col items-center justify-center rounded-full border border-white/70 bg-black/10 text-white/90 backdrop-blur-[1px]",
                large ? "h-16 w-16" : "h-10 w-10",
              )}
            >
              <span className={cn("display font-semibold leading-none", large ? "text-[14px]" : "text-[9px]")}>
                {t("create.cover.stampBrand")}
              </span>
              <span
                className={cn(
                  "mt-0.5 uppercase tracking-[0.16em] text-white/60",
                  large ? "text-[5px]" : "text-[3px]",
                )}
              >
                PHOTRAIL
              </span>
            </span>
          )}
        </div>
      </div>
    );
  }

  if (template === "film") {
    return (
      <div
        aria-hidden="true"
        className={cn(
          "pointer-events-none absolute inset-x-0 top-0 z-[5] bg-[#0d0d0f] text-white shadow-[0_4px_18px_rgba(0,0,0,0.3)]",
          className,
        )}
      >
        <SprocketRow compact={compact} large={large} />
        <div
          className={cn(
            "flex items-center gap-2",
            compact ? "px-1.5 py-1" : large ? "px-5 py-2.5" : "px-2.5 py-1.5",
          )}
        >
          <span
            className={cn(
              "display shrink-0 font-semibold tracking-[0.16em] text-[#ffd166]",
              compact ? "text-[5px]" : large ? "text-[10px]" : "text-[7px]",
            )}
          >
            PHOTRAIL
          </span>
          <p
            className={cn(
              "min-w-0 flex-1 truncate font-medium leading-tight",
              compact ? "text-[6px]" : large ? "text-[15px]" : "text-[9px]",
            )}
          >
            {text}
          </p>
          <span
            className={cn(
              "shrink-0 uppercase tracking-[0.16em] text-white/45",
              compact ? "text-[3px]" : large ? "text-[7px]" : "text-[5px]",
            )}
          >
            {location || "35MM"}
          </span>
        </div>
        {excerpt && (
          <p
            className={cn(
              "line-clamp-3 whitespace-pre-line text-white/65",
              compact ? "px-1.5 pb-1 text-[3px] leading-relaxed" : large ? "px-5 pb-2 text-[10px] leading-relaxed" : "px-2.5 pb-1.5 text-[6px] leading-relaxed",
            )}
          >
            {excerpt}
          </p>
        )}
        <SprocketRow compact={compact} large={large} />
      </div>
    );
  }

  if (template === "headline") {
    return (
      <div
        aria-hidden="true"
        className={cn(
          "pointer-events-none absolute inset-0 z-[5] flex items-start justify-center bg-gradient-to-b from-black/45 via-black/10 to-transparent",
          compact ? "p-1.5 pt-2" : large ? "p-8 pt-10" : "p-3 pt-4",
          className,
        )}
      >
        <div className="flex max-w-full flex-col items-center">
          <p
            className={cn(
              "font-semibold uppercase tracking-[0.28em] text-white/65",
              compact ? "text-[4px]" : large ? "text-[9px]" : "text-[6px]",
            )}
          >
            {location ? `${location} · Travel Note` : "Travel Note"}
          </p>
          <p
            className={cn(
              "display mt-1.5 line-clamp-2 text-center font-semibold leading-[1.05] text-white",
              compact ? "text-[9px]" : large ? "text-[34px]" : "text-[15px]",
              titleShadow,
            )}
          >
            {text}
          </p>
          <span className={cn("mt-2 h-[2px] rounded-full bg-white/80", compact ? "w-3" : large ? "w-10" : "w-5")} />
          {date && (
            <span
              className={cn(
                "mt-1.5 uppercase tracking-[0.3em] text-white/50",
                compact ? "text-[3px]" : large ? "text-[7px]" : "text-[5px]",
              )}
            >
              {date}
            </span>
          )}
          {excerpt && (
            <p
              className={cn(
                "mt-2 line-clamp-4 max-w-[90%] whitespace-pre-line leading-relaxed text-white/70",
                compact ? "text-[4px]" : large ? "text-[12px]" : "text-[7px]",
              )}
            >
              {excerpt}
            </p>
          )}
        </div>
      </div>
    );
  }

  if (template === "magazine") {
    return (
      <div
        aria-hidden="true"
        className={cn(
          "pointer-events-none absolute inset-x-0 top-0 z-[5] bg-gradient-to-b from-black/70 via-black/30 to-transparent",
          compact ? "px-1.5 pb-4 pt-1.5" : large ? "px-6 pb-14 pt-5" : "px-3 pb-8 pt-2.5",
          className,
        )}
      >
        <div className="flex items-end justify-between gap-2">
          <p
            className={cn(
              "display font-black leading-none tracking-[-0.06em] text-white",
              compact ? "text-[11px]" : large ? "text-[42px]" : "text-[23px]",
            )}
          >
            PHOTRAIL
          </p>
          <span
            className={cn(
              "mb-0.5 shrink-0 uppercase tracking-[0.2em] text-white/50",
              compact ? "text-[3px]" : large ? "text-[7px]" : "text-[5px]",
            )}
          >
            Vol.01
          </span>
        </div>
        <div
          className={cn(
            "mt-1 flex items-center gap-1.5 border-t border-white/25 pt-1 uppercase tracking-[0.2em] text-white/55",
            compact ? "text-[3px]" : large ? "text-[7px]" : "text-[5px]",
          )}
        >
          <span className="truncate">{location || "Travel"}</span>
          {date && (
            <>
              <span className="h-0.5 w-0.5 shrink-0 rounded-full bg-white/40" />
              <span className="shrink-0">{date}</span>
            </>
          )}
        </div>
        <p
          className={cn(
            "display mt-2 line-clamp-2 font-medium leading-snug text-white",
            compact ? "text-[7px]" : large ? "text-[19px]" : "text-[10px]",
            titleShadow,
          )}
        >
          {text}
        </p>
        {excerpt && (
          <p
            className={cn(
              "mt-1.5 line-clamp-4 whitespace-pre-line leading-relaxed text-white/70",
              compact ? "text-[4px]" : large ? "text-[12px]" : "text-[7px]",
            )}
          >
            {excerpt}
          </p>
        )}
      </div>
    );
  }

  if (template === "ticket") {
    return (
      <div
        aria-hidden="true"
        className={cn(
          "pointer-events-none absolute z-[5] -rotate-2",
          compact ? "left-1.5 top-2 max-w-[78%]" : large ? "left-5 top-5 max-w-[76%]" : "left-3 top-3 max-w-[78%]",
          className,
        )}
      >
        <div
          className={cn(
            "flex overflow-hidden bg-[#fbfaf6] text-[#1b1917] shadow-[0_6px_22px_rgba(0,0,0,0.3)]",
            compact ? "rounded-[3px]" : "rounded-[5px]",
          )}
        >
          <div className={cn("min-w-0", compact ? "px-1.5 py-1" : large ? "px-3.5 py-2.5" : "px-2.5 py-1.5")}>
            <p
              className={cn(
                "truncate font-semibold uppercase tracking-[0.2em] text-black/40",
                compact ? "text-[3px]" : large ? "text-[6px]" : "text-[4px]",
              )}
            >
              Photrail · Boarding
            </p>
            <p
              className={cn(
                "display mt-0.5 line-clamp-2 font-semibold leading-tight",
                compact ? "text-[6px]" : large ? "text-[15px]" : "text-[9px]",
              )}
            >
              {text}
            </p>
            {excerpt && (
              <p
                className={cn(
                  "mt-1 line-clamp-4 whitespace-pre-line leading-relaxed text-black/55",
                  compact ? "text-[3px]" : large ? "text-[10px]" : "text-[6px]",
                )}
              >
                {excerpt}
              </p>
            )}
            <p
              className={cn(
                "mt-1 truncate uppercase tracking-[0.16em] text-black/40",
                compact ? "text-[3px]" : large ? "text-[6px]" : "text-[4px]",
              )}
            >
              {location || "On the road"}
              {date ? ` · ${date}` : ""}
            </p>
          </div>
          <div
            className={cn(
              "flex shrink-0 items-center justify-center border-l border-dashed border-white/40 bg-[#ece8df]",
              compact ? "w-2.5" : large ? "w-7" : "w-5",
            )}
          >
            {!compact && (
              <span
                className={cn(
                  "font-semibold tracking-[0.18em] text-[#171614]",
                  large ? "text-[8px]" : "text-[5px]",
                )}
                style={{ writingMode: "vertical-rl" }}
              >
                {t("create.cover.stampBrand")}
              </span>
            )}
          </div>
        </div>
      </div>
    );
  }

  if (template === "tape") {
    return (
      <div
        aria-hidden="true"
        className={cn(
          "pointer-events-none absolute z-[5] -rotate-[1.5deg]",
          compact ? "left-2 top-2 max-w-[80%]" : large ? "left-6 top-6 max-w-[76%]" : "left-3 top-3 max-w-[80%]",
          className,
        )}
      >
        <div
          className={cn(
            "relative bg-[#f4ecd8]/95 text-[#1b1917] shadow-[0_5px_16px_rgba(0,0,0,0.24)] backdrop-blur-[1px]",
            compact ? "px-1.5 py-1" : large ? "px-4 py-2.5" : "px-3 py-2",
          )}
        >
          <span className="absolute inset-y-0 left-0 w-[3px] bg-black/15" />
          <p
            className={cn(
              "display line-clamp-2 font-semibold leading-tight",
              compact ? "text-[6px]" : large ? "text-[17px]" : "text-[10px]",
            )}
          >
            {text}
          </p>
          {excerpt && (
            <p
              className={cn(
                "mt-1 line-clamp-4 whitespace-pre-line leading-relaxed text-black/55",
                compact ? "text-[3px]" : large ? "text-[10px]" : "text-[6px]",
              )}
            >
              {excerpt}
            </p>
          )}
          <p
            className={cn(
              "mt-1 truncate uppercase tracking-[0.22em] text-black/40",
              compact ? "text-[3px]" : large ? "text-[6px]" : "text-[4px]",
            )}
          >
            {location || "Photrail"}
            {date ? ` · ${date}` : ""}
          </p>
        </div>
      </div>
    );
  }

  if (template === "quote") {
    return (
      <div
        aria-hidden="true"
        className={cn(
          "pointer-events-none absolute inset-0 z-[5] flex flex-col items-center justify-center bg-black/25 text-center",
          compact ? "p-2" : large ? "p-8" : "p-4",
          className,
        )}
      >
        <span
          className={cn(
            "display font-semibold leading-[0.7] text-white/25",
            compact ? "text-[18px]" : large ? "text-[64px]" : "text-[32px]",
          )}
        >
          “
        </span>
        <p
          className={cn(
            "display mt-1 line-clamp-3 font-medium leading-relaxed text-white",
            compact ? "text-[7px]" : large ? "text-[24px]" : "text-[12px]",
            titleShadow,
          )}
        >
          {text}
        </p>
        {excerpt && (
          <p
            className={cn(
              "mt-1.5 line-clamp-4 max-w-[86%] whitespace-pre-line leading-relaxed text-white/65",
              compact ? "text-[4px]" : large ? "text-[11px]" : "text-[7px]",
            )}
          >
            {excerpt}
          </p>
        )}
        <span className={cn("mt-2 h-px bg-white/40", compact ? "w-3" : large ? "w-8" : "w-5")} />
        <span
          className={cn(
            "mt-1.5 uppercase tracking-[0.26em] text-white/55",
            compact ? "text-[3px]" : large ? "text-[7px]" : "text-[5px]",
          )}
        >
          {location || "Photrail"}
          {date ? ` · ${date}` : ""}
        </span>
      </div>
    );
  }

  if (template === "note") {
    return (
      <div
        aria-hidden="true"
        className={cn(
          "pointer-events-none absolute inset-0 z-[5] flex items-start justify-center",
          compact ? "p-2 pt-3" : large ? "p-8 pt-10" : "p-4 pt-5",
          className,
        )}
      >
        <div
          className={cn(
            "relative -rotate-1 bg-[#fbf8f0] text-[#26211c] shadow-[0_6px_18px_rgba(0,0,0,0.25)]",
            compact ? "max-w-[88%] px-1.5 py-1.5" : large ? "max-w-[80%] px-4 py-3" : "max-w-[86%] px-3 py-2",
          )}
        >
          <span
            className={cn(
              "absolute left-1/2 top-0 -translate-x-1/2 -translate-y-1/2 rotate-2 bg-black/20",
              compact ? "h-1 w-4" : large ? "h-2.5 w-9" : "h-1.5 w-6",
            )}
          />
          <p
            className={cn(
              "display line-clamp-3 font-semibold leading-snug",
              compact ? "text-[6px]" : large ? "text-[19px]" : "text-[10px]",
            )}
          >
            {text}
          </p>
          {excerpt && (
            <p
              className={cn(
                "mt-1 line-clamp-4 whitespace-pre-line leading-relaxed text-black/55",
                compact ? "text-[3px]" : large ? "text-[10px]" : "text-[6px]",
              )}
            >
              {excerpt}
            </p>
          )}
          <div
            className={cn(
              "mt-1.5 flex items-center justify-between gap-2 border-t border-black/10 pt-1 uppercase tracking-[0.16em] text-black/40",
              compact ? "text-[2.5px]" : large ? "text-[6px]" : "text-[4px]",
            )}
          >
            <span className="truncate">{location || "Photrail"}</span>
            {date && <span className="shrink-0">{date}</span>}
          </div>
        </div>
      </div>
    );
  }

  // minimal
  return (
    <div
      aria-hidden="true"
      className={cn(
        "pointer-events-none absolute inset-x-0 top-0 z-[5] bg-gradient-to-b from-black/35 to-transparent",
        compact ? "px-1.5 pb-4 pt-2" : large ? "px-6 pb-12 pt-6" : "px-3 pb-7 pt-3",
        className,
      )}
    >
      <div className="flex items-center gap-1.5">
        <span className={cn("rounded-full bg-white/70", compact ? "h-[2px] w-[2px]" : "h-1 w-1")} />
        <span className={cn("uppercase tracking-[0.32em] text-white/60", metaSize)}>Photrail</span>
      </div>
      <p
        className={cn(
          "display mt-2 line-clamp-2 font-normal leading-snug text-white/95",
          compact ? "text-[7px]" : large ? "text-[21px]" : "text-[11px]",
          titleShadow,
        )}
      >
        {text}
      </p>
      {excerpt && (
        <p
          className={cn(
            "mt-1.5 line-clamp-4 whitespace-pre-line leading-relaxed text-white/65",
            compact ? "text-[4px]" : large ? "text-[11px]" : "text-[7px]",
          )}
        >
          {excerpt}
        </p>
      )}
      <div
        className={cn(
          "mt-2 flex items-center justify-between gap-2 border-t border-white/25 pt-1 uppercase tracking-[0.22em] text-white/50",
          compact ? "text-[3px]" : large ? "text-[7px]" : "text-[5px]",
        )}
      >
        <span className="truncate">{location || "Travel"}</span>
        {date && <span className="shrink-0">{date}</span>}
      </div>
    </div>
  );
}

interface TextCoverArtworkProps {
  template?: string;
  title?: string;
  body?: string;
  city?: string;
  date?: string;
  seed: string;
  variant?: CoverVariant;
  compact?: boolean;
  /** 个人主页网格底部有编辑 / 删除按钮时，把落款向上让一点 */
  reserveActions?: boolean;
  className?: string;
}

/**
 * 纯文字随记的完整封面。照片封面靠构图，文字封面则要把整张画布
 * 填满，所以这里为同一组模版做了文字版排版。
 */
export function TextCoverArtwork({
  template,
  title,
  body,
  city,
  date,
  seed,
  variant = "tile",
  compact = false,
  reserveActions = false,
  className,
}: TextCoverArtworkProps) {
  const { t } = useLocale();
  const large = !compact && (variant === "feed" || variant === "wide");
  const display = title?.trim() || t("create.textFallback");
  const excerpt = body?.trim();
  const location = city?.trim();
  const lift = reserveActions && !compact ? "mb-6" : undefined;

  const pad = compact ? "p-2" : large ? "p-8" : "p-4";
  const titleSize = compact ? "text-[9px]" : large ? "text-[30px]" : "text-[15px]";
  const bodySize = compact ? "text-[4px] leading-[1.7]" : large ? "text-[12px] leading-[1.8]" : "text-[7px] leading-[1.7]";
  const metaSize = compact ? "text-[3px]" : large ? "text-[8px]" : "text-[5px]";
  const shadow = "drop-shadow-[0_1px_5px_rgba(0,0,0,0.35)]";
  const active = isCoverTemplate(template) ? template : "none";

  const stateClass = "relative h-full w-full overflow-hidden";
  const background = (
    <>
      <div className="absolute inset-0" style={{ background: gradientFor(seed) }} />
      <div className="absolute inset-0 opacity-15 [background-image:radial-gradient(circle_at_20%_20%,#fff_1px,transparent_1px)] [background-size:22px_22px]" />
      <div className="absolute inset-0 bg-black/25" />
    </>
  );

  if (active === "none") {
    return (
      <div className={cn(stateClass, "flex items-center justify-center text-center text-white", pad, className)}>
        {background}
        <p className={cn("display relative line-clamp-5 whitespace-pre-line leading-relaxed text-white/95", titleSize)}>
          {display}
        </p>
      </div>
    );
  }

  if (active === "journal") {
    return (
      <div className={cn(stateClass, "flex flex-col text-left text-white", pad, className)}>
        {background}
        <div className="relative flex items-center gap-1.5">
          <span className={cn("h-px bg-white/60", compact ? "w-2" : large ? "w-6" : "w-4")} />
          <span className={cn("truncate font-medium uppercase tracking-[0.22em] text-white/70", metaSize)}>
            {location || "Photrail"}
          </span>
          {date && <span className={cn("ml-auto shrink-0 text-white/45", metaSize)}>{date}</span>}
        </div>
        <p className={cn("display relative mt-3 line-clamp-3 font-semibold leading-[1.15]", titleSize, shadow)}>
          {display}
        </p>
        {excerpt && (
          <p className={cn("relative mt-2 line-clamp-6 whitespace-pre-line text-white/75", bodySize)}>
            {excerpt}
          </p>
        )}
        <div className={cn("relative mt-auto flex items-center gap-2", lift)}>
          <span className={cn("h-[2px] rounded-full bg-white/80", compact ? "w-3" : large ? "w-8" : "w-5")} />
          <span className={cn("uppercase tracking-[0.24em] text-white/45", metaSize)}>Travel Note</span>
        </div>
      </div>
    );
  }

  if (active === "postcard") {
    return (
      <div className={cn(stateClass, "text-white", className)}>
        {background}
        <span
          className={cn(
            "absolute rounded-[2px] border border-white/70",
            compact ? "inset-1" : large ? "inset-4" : "inset-2",
          )}
        />
        <div className={cn("relative flex h-full items-center justify-center", compact ? "p-2.5" : large ? "p-10" : "p-5")}>
          <div
            className={cn(
              "w-[82%] rounded-[3px] bg-[#fbfaf6]/95 text-center text-[#1b1917] shadow-[0_6px_20px_rgba(0,0,0,0.25)]",
              compact
                ? "px-1.5 py-1.5"
                : cn("flex min-h-[56%] flex-col justify-center", large ? "px-5 py-4" : "px-3 py-2.5"),
            )}
          >
            <p className={cn("uppercase tracking-[0.24em] text-black/35", compact ? "text-[2.5px]" : large ? "text-[6px]" : "text-[4px]")}>
              Postcard
            </p>
            <p className={cn("display mt-1 line-clamp-3 font-semibold leading-snug", compact ? "text-[7px]" : large ? "text-[20px]" : "text-[10px]")}>
              {display}
            </p>
            {excerpt && (
              <p className={cn("mt-1.5 line-clamp-5 whitespace-pre-line text-black/55", compact ? "text-[3px]" : large ? "text-[10px]" : "text-[6px]")}>
                {excerpt}
              </p>
            )}
            <p className={cn("mt-2 truncate uppercase tracking-[0.18em] text-black/40", compact ? "text-[2.5px]" : large ? "text-[6px]" : "text-[4px]")}>
              {location || "Photrail"}
              {date ? ` · ${date}` : ""}
            </p>
          </div>
        </div>
        {!compact && variant !== "mini" && (
          <span
            className={cn(
              "absolute right-4 top-4 flex rotate-6 flex-col items-center justify-center rounded-full border border-white/70 bg-black/10 text-white/90 backdrop-blur-[1px]",
              large ? "h-16 w-16" : "h-10 w-10",
            )}
          >
            <span className={cn("display font-semibold leading-none", large ? "text-[14px]" : "text-[9px]")}>
              {t("create.cover.stampBrand")}
            </span>
            <span className={cn("mt-0.5 uppercase tracking-[0.16em] text-white/60", large ? "text-[5px]" : "text-[3px]")}>
              PHOTRAIL
            </span>
          </span>
        )}
      </div>
    );
  }

  if (active === "film") {
    return (
      <div className={cn(stateClass, "flex flex-col bg-[#0d0d0f]/92 text-white", className)}>
        <SprocketRow compact={compact} large={large} />
        <div className={cn("flex flex-1 flex-col justify-center", compact ? "px-1.5" : large ? "px-6" : "px-3")}>
          <span className={cn("display font-semibold tracking-[0.18em] text-[#ffd166]", compact ? "text-[3px]" : large ? "text-[9px]" : "text-[6px]")}>
            PHOTRAIL · 35MM
          </span>
          <p className={cn("display mt-1.5 line-clamp-3 font-semibold leading-tight", compact ? "text-[9px]" : large ? "text-[27px]" : "text-[13px]")}>
            {display}
          </p>
          {excerpt && (
            <p className={cn("mt-1.5 line-clamp-5 whitespace-pre-line text-white/60", bodySize)}>
              {excerpt}
            </p>
          )}
          <div className={cn("mt-2 flex items-center justify-between gap-2 uppercase tracking-[0.18em] text-white/40", metaSize)}>
            <span className="truncate">{location || "On the road"}</span>
            {date && <span className="shrink-0">{date}</span>}
          </div>
        </div>
        <SprocketRow compact={compact} large={large} />
      </div>
    );
  }

  if (active === "headline") {
    return (
      <div className={cn(stateClass, "flex flex-col items-center justify-center text-center text-white", pad, className)}>
        {background}
        <p className={cn("relative font-semibold uppercase tracking-[0.28em] text-white/60", metaSize)}>
          {location ? `${location} · Travel Note` : "Travel Note"}
        </p>
        <p className={cn("display relative mt-2 line-clamp-3 font-semibold leading-[1.08]", compact ? "text-[10px]" : large ? "text-[36px]" : "text-[17px]", shadow)}>
          {display}
        </p>
        <span className={cn("relative mt-2 h-[2px] rounded-full bg-white/80", compact ? "w-3" : large ? "w-10" : "w-5")} />
        {excerpt && (
          <p className={cn("relative mt-2 line-clamp-5 whitespace-pre-line text-white/70", bodySize)}>
            {excerpt}
          </p>
        )}
        {date && <span className={cn("relative mt-2 uppercase tracking-[0.3em] text-white/45", metaSize)}>{date}</span>}
      </div>
    );
  }

  if (active === "magazine") {
    return (
      <div className={cn(stateClass, "flex flex-col text-white", pad, className)}>
        {background}
        <div className="relative flex items-end justify-between gap-2">
          <p className={cn("display font-black leading-none tracking-[-0.06em]", compact ? "text-[12px]" : large ? "text-[46px]" : "text-[25px]")}>
            PHOTRAIL
          </p>
          <span className={cn("mb-0.5 shrink-0 uppercase tracking-[0.2em] text-white/50", metaSize)}>Vol.01</span>
        </div>
        <div className={cn("relative mt-1 flex items-center gap-1.5 border-t border-white/25 pt-1 uppercase tracking-[0.2em] text-white/55", metaSize)}>
          <span className="truncate">{location || "Travel"}</span>
          {date && (
            <>
              <span className="h-0.5 w-0.5 shrink-0 rounded-full bg-white/40" />
              <span className="shrink-0">{date}</span>
            </>
          )}
        </div>
        <p className={cn("display relative mt-3 line-clamp-3 font-medium leading-snug", compact ? "text-[8px]" : large ? "text-[22px]" : "text-[11px]", shadow)}>
          {display}
        </p>
        {excerpt && (
          <p className={cn("relative mt-1.5 line-clamp-6 whitespace-pre-line text-white/70", bodySize)}>
            {excerpt}
          </p>
        )}
        <p className={cn("relative mt-auto uppercase tracking-[0.24em] text-white/35", metaSize, lift)}>
          {t("create.cover.wordmarkPhotrail")}
        </p>
      </div>
    );
  }

  if (active === "ticket") {
    return (
      <div className={cn(stateClass, "flex items-center justify-center text-white", compact ? "p-2" : large ? "p-8" : "p-4", className)}>
        {background}
        <div
          className={cn(
            "relative -rotate-2 overflow-hidden rounded-[5px] bg-[#fbfaf6] text-[#1b1917] shadow-[0_8px_26px_rgba(0,0,0,0.3)]",
            compact ? "w-[86%]" : large ? "w-[72%]" : "w-[80%]",
          )}
        >
          <div className={cn(compact ? "px-2 py-1.5" : large ? "px-4 py-3.5" : "px-3 py-2.5")}>
            <p className={cn("truncate font-semibold uppercase tracking-[0.2em] text-black/40", compact ? "text-[2.5px]" : large ? "text-[6px]" : "text-[4px]")}>
              Photrail · Boarding
            </p>
            <p className={cn("display mt-1 line-clamp-2 font-semibold leading-tight", compact ? "text-[7px]" : large ? "text-[16px]" : "text-[10px]")}>
              {display}
            </p>
            {excerpt && (
              <p className={cn("mt-1 line-clamp-4 whitespace-pre-line text-black/55", compact ? "text-[3px]" : large ? "text-[9px]" : "text-[5.5px]")}>
                {excerpt}
              </p>
            )}
            <p className={cn("mt-1.5 flex items-center justify-between gap-2 uppercase tracking-[0.16em] text-black/40", compact ? "text-[2.5px]" : large ? "text-[6px]" : "text-[4px]")}>
              <span className="truncate">{location || "On the road"}</span>
              {date && <span className="shrink-0">{date}</span>}
            </p>
          </div>
          <div className={cn("flex items-center justify-center border-t border-dashed border-white/40 bg-[#ece8df]", compact ? "h-1.5" : large ? "h-5" : "h-3")}>
            {!compact && (
              <span className={cn("font-semibold tracking-[0.3em] text-[#171614]", large ? "text-[7px]" : "text-[4px]")}>
                {t("create.cover.stampBrand")}
              </span>
            )}
          </div>
        </div>
      </div>
    );
  }

  if (active === "tape") {
    return (
      <div className={cn(stateClass, "flex items-center justify-center text-white", compact ? "p-2" : large ? "p-8" : "p-4", className)}>
        {background}
        <div
          className={cn(
            "relative -rotate-1 bg-[#f4ecd8]/95 text-[#1b1917] shadow-[0_6px_20px_rgba(0,0,0,0.26)]",
            compact ? "w-[86%] px-2 py-1.5" : large ? "w-[74%] px-5 py-4" : "w-[82%] px-3 py-2.5",
          )}
        >
          <span className="absolute inset-y-0 left-0 w-[3px] bg-black/15" />
          <p className={cn("display line-clamp-3 font-semibold leading-tight", compact ? "text-[7px]" : large ? "text-[20px]" : "text-[11px]")}>
            {display}
          </p>
          {excerpt && (
            <p className={cn("mt-1 line-clamp-5 whitespace-pre-line text-black/55", compact ? "text-[3px]" : large ? "text-[10px]" : "text-[6px]")}>
              {excerpt}
            </p>
          )}
          <p className={cn("mt-1.5 truncate uppercase tracking-[0.22em] text-black/40", compact ? "text-[2.5px]" : large ? "text-[6px]" : "text-[4px]")}>
            {location || "Photrail"}
            {date ? ` · ${date}` : ""}
          </p>
        </div>
      </div>
    );
  }

  if (active === "quote") {
    return (
      <div className={cn(stateClass, "flex flex-col items-center justify-center text-center text-white", pad, className)}>
        {background}
        <span className={cn("display relative font-semibold leading-[0.7] text-white/25", compact ? "text-[20px]" : large ? "text-[64px]" : "text-[34px]")}>
          “
        </span>
        <p className={cn("display relative mt-1 line-clamp-3 font-medium leading-relaxed", compact ? "text-[8px]" : large ? "text-[26px]" : "text-[13px]", shadow)}>
          {display}
        </p>
        {excerpt && (
          <p className={cn("relative mt-2 line-clamp-5 max-w-[90%] whitespace-pre-line text-white/65", bodySize)}>
            {excerpt}
          </p>
        )}
        <span className={cn("relative mt-2 h-px bg-white/40", compact ? "w-3" : large ? "w-8" : "w-5")} />
        <span className={cn("relative mt-1.5 uppercase tracking-[0.26em] text-white/50", metaSize)}>
          {location || "Photrail"}
          {date ? ` · ${date}` : ""}
        </span>
      </div>
    );
  }

  if (active === "note") {
    return (
      <div className={cn(stateClass, "flex flex-col bg-[#f4ecd8] text-[#26211c]", pad, className)}>
        <span
          className={cn(
            "absolute left-1/2 top-0 z-10 -translate-x-1/2 bg-black/20",
            compact ? "h-1 w-5" : large ? "h-3 w-12" : "h-2 w-8",
          )}
        />
        <p className={cn("relative uppercase tracking-[0.24em] text-black/35", metaSize)}>
          {t("create.cover.noteBrand")}
        </p>
        <p className={cn("display relative mt-2 line-clamp-3 font-semibold leading-snug", compact ? "text-[8px]" : large ? "text-[22px]" : "text-[12px]")}>
          {display}
        </p>
        {excerpt && (
          <p className={cn("relative mt-1.5 line-clamp-6 whitespace-pre-line text-black/55", bodySize)}>
            {excerpt}
          </p>
        )}
        <p className={cn("relative mt-auto truncate uppercase tracking-[0.18em] text-black/40", metaSize, lift)}>
          {location || "Photrail"}
          {date ? ` · ${date}` : ""}
        </p>
      </div>
    );
  }

  // minimal
  return (
    <div className={cn(stateClass, "flex flex-col text-white", pad, className)}>
      {background}
      <div className="relative flex items-center gap-1.5">
        <span className={cn("rounded-full bg-white/70", compact ? "h-[2px] w-[2px]" : "h-1 w-1")} />
        <span className={cn("uppercase tracking-[0.32em] text-white/60", metaSize)}>Photrail</span>
      </div>
      <p className={cn("display relative mt-4 line-clamp-3 font-normal leading-snug text-white/95", compact ? "text-[9px]" : large ? "text-[26px]" : "text-[14px]", shadow)}>
        {display}
      </p>
      {excerpt && (
        <p className={cn("relative mt-2 line-clamp-6 whitespace-pre-line text-white/65", bodySize)}>
          {excerpt}
        </p>
      )}
      <div className={cn("relative mt-auto flex items-center justify-between gap-2 border-t border-white/25 pt-1 uppercase tracking-[0.22em] text-white/50", metaSize, lift)}>
        <span className="truncate">{location || "Travel"}</span>
        {date && <span className="shrink-0">{date}</span>}
      </div>
    </div>
  );
}

function SprocketRow({ compact, large }: { compact: boolean; large: boolean }) {
  return (
    <div
      className={cn(
        "flex items-center justify-between",
        compact ? "h-1 px-1" : large ? "h-2.5 px-3" : "h-1.5 px-2",
      )}
    >
      {Array.from({ length: 14 }).map((_, i) => (
        <span
          key={i}
          className={cn(
            "rounded-[1px] bg-white/25",
            compact ? "h-px w-[2px]" : large ? "h-1.5 w-2" : "h-1 w-1.5",
          )}
        />
      ))}
    </div>
  );
}

interface CoverTemplatePickerProps {
  value: string;
  onChange: (id: string) => void;
  previewSrc?: string;
  previewFilter?: string;
  title: string;
  body?: string;
  city?: string;
  date?: string;
  /** 纯文字随记：用渐变纸面做预览，而不是照片 */
  textMode?: boolean;
  seed?: string;
  className?: string;
}

/** 发布页的横滑模版选择器，每个选项都用当前照片实时预览。 */
export function CoverTemplatePicker({
  value,
  onChange,
  previewSrc,
  previewFilter,
  title,
  body,
  city,
  date,
  textMode = false,
  seed,
  className,
}: CoverTemplatePickerProps) {
  const { t } = useLocale();
  const active = COVER_TEMPLATES.find((tpl) => tpl.id === value);
  const scrollerRef = useRef<HTMLDivElement>(null);

  // 选中项可能在横向列表之外，把它轻轻带回视野，但不带动整页滚动。
  useEffect(() => {
    const scroller = scrollerRef.current;
    const selected = scroller?.querySelector<HTMLElement>(`[data-template="${value}"]`);
    if (!scroller || !selected) return;
    const scrollerRect = scroller.getBoundingClientRect();
    const selectedRect = selected.getBoundingClientRect();
    const delta = selectedRect.left - scrollerRect.left - (scroller.clientWidth - selectedRect.width) / 2;
    scroller.scrollLeft += delta;
  }, [value]);

  // 鼠标滚轮 / 触控板上下滑动时，把模版条横向滚起来。
  useWheelScroll(scrollerRef);

  return (
    <div className={cn("surface p-4", className)}>
      <div className="mb-3 flex items-center justify-between gap-3">
        <span className="label mb-0">{t("create.cover.templateLabel")}</span>
        <span className="truncate text-[11px] text-stone">
          {active?.id === "none" && textMode
            ? t("create.cover.textOnlyGradient")
            : active
              ? t(active.hintKey)
              : t("create.cover.defaultHint")}
        </span>
      </div>
      <div
        ref={scrollerRef}
        role="group"
        aria-label={t("create.cover.templateLabel")}
        className="hide-scrollbar -mx-1 flex gap-3 overflow-x-auto px-1 pb-1"
      >
        {COVER_TEMPLATES.map((tpl) => {
          const selected = value === tpl.id;
          return (
            <button
              key={tpl.id}
              type="button"
              data-template={tpl.id}
              onClick={() => onChange(tpl.id)}
              title={t(tpl.hintKey)}
              className="group flex w-[92px] shrink-0 flex-col items-center gap-1.5"
              aria-pressed={selected}
            >
              <span
                className={cn(
                  "relative block h-[115px] w-[92px] overflow-hidden rounded-lg border-2 bg-mist transition",
                  selected
                    ? "border-ink shadow-[0_0_0_3px_rgba(23,22,20,0.14)]"
                    : "border-transparent group-hover:border-ink/20",
                )}
              >
                {textMode ? (
                  <TextCoverArtwork
                    template={tpl.id}
                    title={title}
                    body={body}
                    city={city}
                    date={date}
                    seed={seed || title || "photrail"}
                    compact
                  />
                ) : (
                  <>
                    <img
                      src={previewSrc || "/cover-sample.svg"}
                      alt=""
                      className={cn("h-full w-full object-cover", filterClass(previewFilter))}
                    />
                    <CoverOverlay
                      template={tpl.id}
                      title={title}
                      body={body}
                      city={city}
                      date={date}
                      compact
                    />
                  </>
                )}
                {selected && (
                  <span className="absolute bottom-1 right-1 z-10 flex h-4 w-4 items-center justify-center rounded-full bg-ink text-paper shadow">
                    <Check size={10} strokeWidth={3} />
                  </span>
                )}
              </span>
              <span
                className={cn(
                  "text-[11px] leading-none",
                  selected ? "font-medium text-ink-soft" : "text-stone",
                )}
              >
                {tpl.id === "none" && textMode ? t("create.cover.noTemplate") : t(tpl.nameKey)}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
