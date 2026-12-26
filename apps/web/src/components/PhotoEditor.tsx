import { useCallback, useRef, useState } from "react";
import { Clapperboard, ImagePlus, Loader2, Play, Trash2, UploadCloud } from "lucide-react";
import { PHOTO_FILTERS } from "@photrail/shared";
import type { PublicUser } from "@photrail/shared";
import { useLocale } from "@/i18n/LocaleContext";
import { LivePhotoView } from "@/components/LivePhotoView";
import { Watermark } from "@/components/Watermark";
import { isHeicFile, isLivePhotoVideo } from "@/lib/heic";
import { cn, filterClass } from "@/lib/utils";

export interface EditorItem {
  id: string;
  file: File;
  preview: string;
  kind: "image" | "video";
  filter: string;
  /** HEIC 转换前的原始文件，上传时单独留存 */
  originalFile?: File;
  /** 前端从 HEIC 中解析出的 EXIF */
  exif?: Record<string, unknown>;
  /** 实况照片的动态片段 */
  isLive?: boolean;
  liveVideo?: File;
  livePreview?: string;
  /** HEIC 元数据像是在说“我是实况照片的静帧”，但还没拿到 MOV */
  liveCandidate?: boolean;
  width?: number;
  height?: number;
  durationSec?: number;
}

interface PhotoEditorProps {
  items: EditorItem[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  onAddFiles: (files: File[]) => void;
  /** 给已经选中的 HEIC 静帧补上同名的实况 MOV */
  onAttachLive?: (id: string, file: File) => void;
  onFilter: (id: string, filter: string) => void;
  onRemove: (id: string) => void;
  user: PublicUser | null;
  city: string;
  date: string;
  uploading?: boolean;
  progress?: number;
  /** 正在本地转换 HEIC / 配对实况照片 */
  processing?: boolean;
}

export function PhotoEditor({
  items,
  selectedId,
  onSelect,
  onAddFiles,
  onAttachLive,
  onFilter,
  onRemove,
  user,
  city,
  date,
  uploading,
  progress = 0,
  processing = false,
}: PhotoEditorProps) {
  const { locale, t } = useLocale();
  const inputRef = useRef<HTMLInputElement>(null);
  const liveInputRef = useRef<HTMLInputElement>(null);
  const [dragOver, setDragOver] = useState(false);
  const selected = items.find((i) => i.id === selectedId) ?? items[0] ?? null;
  const activeFilter = PHOTO_FILTERS.find((f) => f.id === (selected?.filter || "original"));
  const filterName = (filter: (typeof PHOTO_FILTERS)[number] | undefined) =>
    filter ? (locale === "en" ? filter.nameEn : filter.name) : t("create.editor.original");
  const maxReached = items.length >= 9;
  // HEIC 静帧还没有实况片段时，给一个补选 MOV 的入口。
  const canAttachLive =
    Boolean(onAttachLive) &&
    selected?.kind === "image" &&
    !selected.isLive &&
    isHeicFile(selected.originalFile ?? selected.file);
  // 元数据命中 ContentIdentifier 时，说明它大概率是实况照片的静帧，提示要更醒目。
  const missingLive = canAttachLive && Boolean(selected?.liveCandidate);

  const handleFiles = useCallback(
    (fileList: FileList | null) => {
      if (!fileList) return;
      const files = Array.from(fileList).filter(
        (f) =>
          f.type.startsWith("image/") ||
          f.type.startsWith("video/") ||
          isHeicFile(f) ||
          isLivePhotoVideo(f),
      );
      if (files.length) onAddFiles(files);
    },
    [onAddFiles],
  );

  return (
    <div className="space-y-4">
      {items.length === 0 ? (
        <button
          type="button"
          disabled={processing}
          onClick={() => inputRef.current?.click()}
          onDragOver={(e) => {
            e.preventDefault();
            setDragOver(true);
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragOver(false);
            handleFiles(e.dataTransfer.files);
          }}
          className={cn(
            "surface flex aspect-[4/3] w-full flex-col items-center justify-center gap-2.5 border-dashed text-stone transition hover:border-ink/40 hover:text-ink-soft disabled:cursor-wait disabled:hover:border-line disabled:hover:text-stone",
            dragOver && "border-ink bg-mist/40 text-ink-soft",
          )}
        >
          <span className="flex h-12 w-12 items-center justify-center rounded-full bg-mist text-ink-soft">
            {processing ? <Loader2 size={22} className="animate-spin" /> : <UploadCloud size={22} />}
          </span>
          <span className="text-sm font-medium text-ink">
            {processing ? t("create.editor.processingHeic") : t("create.editor.dropHere")}
          </span>
          <span className="text-xs">{t("create.editor.supportedFormats")}</span>
          <span className="mt-1 max-w-xs text-center text-[11px] text-stone/80">
            {t("create.editor.liveHint")}
          </span>
        </button>
      ) : (
        <>
          <div className="surface relative overflow-hidden">
            <div className="relative flex min-h-[280px] items-center justify-center bg-mist sm:min-h-[420px]">
              {missingLive && (
                <span className="absolute left-3 top-3 z-10 inline-flex items-center gap-1.5 rounded-full border border-white/25 bg-ink/80 px-2.5 py-1 text-[9px] font-semibold uppercase tracking-[0.14em] text-paper backdrop-blur">
                  <span className="h-1.5 w-1.5 rounded-full bg-white" />
                  {t("create.editor.liveMissingBadge")}
                </span>
              )}
              {selected &&
                (selected.kind === "video" ? (
                  <video
                    src={selected.preview}
                    controls
                    playsInline
                    className="max-h-[560px] w-full object-contain"
                  />
                ) : (
                  <>
                    {selected.livePreview ? (
                      <LivePhotoView
                        videoSrc={selected.livePreview}
                        className="w-full"
                        videoClassName={filterClass(selected.filter)}
                        fit="contain"
                      >
                        <img
                          src={selected.preview}
                          alt={t("create.editor.selectedPhotoAlt")}
                          className={cn(
                            "max-h-[560px] w-full object-contain",
                            filterClass(selected.filter),
                          )}
                        />
                      </LivePhotoView>
                    ) : (
                      <img
                        src={selected.preview}
                        alt={t("create.editor.selectedPhotoAlt")}
                        className={cn(
                          "max-h-[560px] w-full object-contain",
                          filterClass(selected.filter),
                        )}
                      />
                    )}
                    {activeFilter?.overlay && (
                      <span
                        className="pointer-events-none absolute inset-0"
                        style={{ background: activeFilter.overlay, opacity: activeFilter.overlayAlpha ?? 0.08 }}
                      />
                    )}
                    {user && (
                      <Watermark
                        template={user.watermarkTemplate}
                        enabled={user.watermarkEnabled}
                        username={user.username}
                        displayName={user.displayName}
                        gender={user.gender}
                        cameraBrand={user.cameraBrand}
                        cameraBrandMark={user.cameraBrandMark}
                        city={city}
                        date={date}
                        exif={{}}
                      />
                    )}
                  </>
                ))}

              {selected && (
                <div className="absolute right-3 top-3 flex items-center gap-2">
                  <span className="rounded-full bg-black/45 px-2.5 py-1 text-[10px] text-white backdrop-blur">
                    {selected.kind === "video"
                      ? t("create.editor.video")
                      : `${selected.isLive ? t("create.editor.livePrefix") : ""}${filterName(activeFilter)}`}
                  </span>
                  <button
                    type="button"
                    onClick={() => onRemove(selected.id)}
                    className="flex h-8 w-8 items-center justify-center rounded-full bg-black/45 text-white backdrop-blur transition hover:bg-like hover:text-paper"
                    aria-label={t("create.editor.remove")}
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              )}

              {(uploading || processing) && (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-black/60 text-white backdrop-blur-sm">
                  <Loader2 size={26} className="animate-spin" />
                  <span className="text-sm">
                    {processing ? t("create.editor.processingHeic") : t("create.uploading", { progress })}
                  </span>
                  {!processing && (
                    <div className="h-1 w-40 overflow-hidden rounded-full bg-white/20">
                      <div className="h-full rounded-full bg-ink transition-all" style={{ width: `${progress}%` }} />
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="flex items-center justify-between gap-3 border-t border-line/80 px-4 py-3">
              <span className="text-[11px] text-stone">
                {selected?.kind === "video"
                  ? t("create.editor.videoNoFilter")
                  : selected?.isLive
                    ? t("create.editor.liveKept")
                    : canAttachLive
                      ? t("create.editor.heicStillHint")
                      : t("create.editor.filterHint")}
              </span>
              <div className="flex shrink-0 items-center gap-2">
                {canAttachLive && (
                  <button
                    type="button"
                    onClick={() => liveInputRef.current?.click()}
                    className="btn-ghost btn-sm"
                  >
                    <Clapperboard size={14} />
                    {t("create.editor.addLiveMov")}
                  </button>
                )}
                <button
                  type="button"
                  disabled={maxReached}
                  onClick={() => inputRef.current?.click()}
                  className="btn-ghost btn-sm shrink-0"
                >
                  <ImagePlus size={14} />
                  {t("create.editor.add")}
                </button>
              </div>
            </div>
          </div>

          {missingLive && (
            <div className="rounded-lg border border-line bg-gold-soft px-4 py-3 text-[11px] leading-relaxed text-ink">
              <p className="font-medium">{t("create.editor.liveDetectedTitle")}</p>
              <p className="mt-1 text-ink-soft">
                {t("create.editor.liveDetectedBody")}
              </p>
              <button
                type="button"
                onClick={() => liveInputRef.current?.click()}
                className="btn-ghost btn-sm mt-2 border-line text-ink hover:bg-mist"
              >
                <Clapperboard size={14} />
                {t("create.editor.chooseMov")}
              </button>
            </div>
          )}

          {selected?.kind === "image" && (
            <div className="surface p-4">
              <div className="mb-3 flex items-center justify-between">
                <span className="label mb-0">{t("create.editor.filters")}</span>
                <span className="text-[11px] text-stone">
                  {t("create.editor.filterCount", { count: PHOTO_FILTERS.length })}
                </span>
              </div>
              <div className="hide-scrollbar -mx-1 flex gap-3 overflow-x-auto px-1 pb-1">
                {PHOTO_FILTERS.map((filter) => (
                  <button
                    key={filter.id}
                    type="button"
                    onClick={() => selected && onFilter(selected.id, filter.id)}
                    className="group flex w-[68px] shrink-0 flex-col items-center gap-1.5"
                  >
                    <span
                      className={cn(
                        "relative block h-[68px] w-[68px] overflow-hidden rounded-xl border-2 transition",
                        selected.filter === filter.id
                          ? "border-ink shadow-[0_0_0_3px_rgba(23,22,20,0.14)]"
                          : "border-transparent group-hover:border-ink/20",
                      )}
                    >
                      <img
                        src={selected.preview}
                        alt={filterName(filter)}
                        className={cn("h-full w-full object-cover", filterClass(filter.id))}
                      />
                      {filter.overlay && (
                        <span
                          className="absolute inset-0"
                          style={{ background: filter.overlay, opacity: filter.overlayAlpha ?? 0.08 }}
                        />
                      )}
                    </span>
                    <span
                      className={cn(
                        "text-[11px]",
                        selected.filter === filter.id ? "font-medium text-ink-soft" : "text-stone",
                      )}
                    >
                      {filterName(filter)}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {items.length > 1 && (
            <div className="hide-scrollbar flex gap-2.5 overflow-x-auto pb-1">
              {items.map((item, index) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelect(item.id)}
                  className={cn(
                    "relative h-16 w-16 shrink-0 overflow-hidden rounded-xl border-2 transition",
                    selected?.id === item.id ? "border-ink" : "border-transparent opacity-70 hover:opacity-100",
                  )}
                >
                  {item.kind === "video" ? (
                    <span className="flex h-full w-full items-center justify-center bg-ink text-paper">
                      <Play size={16} fill="currentColor" />
                    </span>
                  ) : (
                    <img
                      src={item.preview}
                      alt={t("create.editor.thumbAlt", { index: index + 1 })}
                      className={cn("h-full w-full object-cover", filterClass(item.filter))}
                    />
                  )}
                  {item.isLive && (
                    <span className="absolute left-0.5 top-0.5 rounded-sm bg-black/55 px-1 text-[8px] font-semibold tracking-[0.08em] text-white">
                      LIVE
                    </span>
                  )}
                  <span className="absolute bottom-0.5 right-0.5 rounded-sm bg-black/55 px-1 text-[9px] text-white">
                    {index + 1}
                  </span>
                </button>
              ))}
              {!maxReached && (
                <button
                  type="button"
                  onClick={() => inputRef.current?.click()}
                  className="flex h-16 w-16 shrink-0 items-center justify-center rounded-xl border border-dashed border-line text-stone transition hover:border-ink hover:text-ink-soft"
                  aria-label={t("create.editor.addMore")}
                >
                  <ImagePlus size={18} />
                </button>
              )}
            </div>
          )}
        </>
      )}

      <input
        ref={inputRef}
        type="file"
        accept="image/*,video/*,.heic,.heif,.mov"
        multiple
        className="hidden"
        onChange={(e) => {
          handleFiles(e.target.files);
          e.target.value = "";
        }}
      />
      <input
        ref={liveInputRef}
        type="file"
        accept="video/quicktime,.mov,video/*"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file && selected && onAttachLive) onAttachLive(selected.id, file);
          e.target.value = "";
        }}
      />
    </div>
  );
}
