import { useEffect, useState } from "react";
import { Download, ImageDown, Loader2, RefreshCw, Share2, X } from "lucide-react";
import {
  renderFootprintPoster,
  type FootprintPosterData,
  type FootprintPosterResult,
} from "@/lib/footprintPoster";
import { useToast } from "@/components/Toast";
import { useLocale } from "@/i18n/LocaleContext";

interface FootprintPosterDialogProps {
  data: FootprintPosterData;
  onClose: () => void;
}

/**
 * 足迹海报预览弹框：打开时在本地 Canvas 生成海报，
 * 支持保存 PNG 或调用系统分享面板。
 */
export function FootprintPosterDialog({ data, onClose }: FootprintPosterDialogProps) {
  const { locale, t } = useLocale();
  const { toast } = useToast();
  const [result, setResult] = useState<FootprintPosterResult | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [sharing, setSharing] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setError("");
    setResult(null);
    renderFootprintPoster(data, locale)
      .then((poster) => {
        if (alive) setResult(poster);
      })
      .catch((err) => {
        if (alive) setError(err instanceof Error ? err.message : t("profile.poster.generateFailedRetry"));
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [data, attempt, locale, t]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = previous;
    };
  }, [onClose]);

  function download() {
    if (!result) return;
    const url = URL.createObjectURL(result.blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = result.fileName;
    link.rel = "noopener";
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 4000);
    toast(t("profile.poster.saved"));
  }

  async function share() {
    if (!result) return;
    const file = new File([result.blob], result.fileName, { type: "image/png" });
    if (typeof navigator !== "undefined" && navigator.canShare?.({ files: [file] })) {
      setSharing(true);
      try {
        await navigator.share({ files: [file], title: t("profile.poster.shareTitle") });
      } catch {
        // 用户取消系统分享时不提示错误
      } finally {
        setSharing(false);
      }
      return;
    }
    download();
    toast(t("profile.poster.shareUnsupported"), "info");
  }

  return (
    <div
      className="fixed inset-0 z-[95] flex items-center justify-center bg-ink/60 p-3 backdrop-blur-sm sm:p-6"
      role="presentation"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={t("profile.poster.dialogAria")}
        className="relative flex max-h-[94vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-line bg-paper shadow-2xl"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-3.5">
          <div className="min-w-0">
            <p className="flex items-center gap-2 text-sm font-semibold">
              <ImageDown size={16} className="text-ink-soft" />
              {t("profile.poster.heading")}
            </p>
            <p className="mt-0.5 text-[11px] text-stone">
              {t("profile.poster.subtitle")}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t("profile.poster.closePreview")}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-stone transition hover:bg-cream hover:text-ink"
          >
            <X size={17} />
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto bg-cream/70 p-4 sm:p-6">
          {loading && (
            <div className="mx-auto flex aspect-[3/4] max-h-[68vh] w-full max-w-[420px] flex-col items-center justify-center gap-3 rounded-lg border border-line bg-paper">
              <Loader2 size={26} className="animate-spin text-ink-soft" />
              <p className="text-xs text-stone">{t("profile.poster.rendering")}</p>
            </div>
          )}

          {!loading && error && (
            <div className="mx-auto flex aspect-[3/4] max-h-[68vh] w-full max-w-[420px] flex-col items-center justify-center gap-3 rounded-lg border border-dashed border-line bg-paper px-6 text-center">
              <p className="text-sm font-semibold">{t("profile.poster.failed")}</p>
              <p className="text-[11px] leading-relaxed text-stone">{error}</p>
              <button
                type="button"
                onClick={() => setAttempt((current) => current + 1)}
                className="btn-outline btn-sm mt-1"
              >
                <RefreshCw size={13} /> {t("profile.poster.retry")}
              </button>
            </div>
          )}

          {!loading && !error && result && (
            <img
              src={result.dataUrl}
              alt={t("profile.poster.imageAlt")}
              className="mx-auto max-h-[68vh] w-auto rounded-lg shadow-[0_18px_50px_rgba(0,0,0,0.18)]"
            />
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line px-5 py-3.5">
          <p className="max-w-md text-[10.5px] leading-relaxed text-stone">
            {data.qrUrl ? t("profile.poster.qrNote") : t("profile.poster.privateNote")}
          </p>
          <div className="flex items-center gap-2">
            <button type="button" onClick={onClose} className="btn-ghost btn-sm">
              {t("profile.close")}
            </button>
            <button
              type="button"
              onClick={() => void share()}
              disabled={!result || sharing}
              className="btn-outline btn-sm"
            >
              {sharing ? <Loader2 size={14} className="animate-spin" /> : <Share2 size={14} />}
              {sharing ? t("profile.poster.sharing") : t("profile.poster.systemShare")}
            </button>
            <button
              type="button"
              onClick={download}
              disabled={!result}
              className="btn-primary btn-sm"
            >
              <Download size={14} />
              {t("profile.poster.save")}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
