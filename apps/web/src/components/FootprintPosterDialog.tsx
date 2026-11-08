import { useEffect, useState } from "react";
import { Download, ImageDown, Loader2, RefreshCw, Share2, X } from "lucide-react";
import {
  renderFootprintPoster,
  type FootprintPosterData,
  type FootprintPosterResult,
} from "@/lib/footprintPoster";
import { useToast } from "@/components/Toast";

interface FootprintPosterDialogProps {
  data: FootprintPosterData;
  onClose: () => void;
}

/**
 * 足迹海报预览弹框：打开时在本地 Canvas 生成海报，
 * 支持保存 PNG 或调用系统分享面板。
 */
export function FootprintPosterDialog({ data, onClose }: FootprintPosterDialogProps) {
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
    renderFootprintPoster(data)
      .then((poster) => {
        if (alive) setResult(poster);
      })
      .catch((err) => {
        if (alive) setError(err instanceof Error ? err.message : "海报生成失败，请稍后重试");
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [data, attempt]);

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
    toast("足迹海报已保存");
  }

  async function share() {
    if (!result) return;
    const file = new File([result.blob], result.fileName, { type: "image/png" });
    if (typeof navigator !== "undefined" && navigator.canShare?.({ files: [file] })) {
      setSharing(true);
      try {
        await navigator.share({ files: [file], title: "我的旅行足迹 · 行迹" });
      } catch {
        // 用户取消系统分享时不提示错误
      } finally {
        setSharing(false);
      }
      return;
    }
    download();
    toast("当前浏览器不支持系统分享，已为你保存海报", "info");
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
        aria-label="旅行足迹海报"
        className="relative flex max-h-[94vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-line bg-paper shadow-2xl"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-3.5">
          <div className="min-w-0">
            <p className="flex items-center gap-2 text-sm font-semibold">
              <ImageDown size={16} className="text-ink-soft" />
              旅行足迹海报
            </p>
            <p className="mt-0.5 text-[11px] text-stone">
              1080 × 1440 PNG · 含国家统计、行迹 logo 与品牌标识
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭海报预览"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-stone transition hover:bg-cream hover:text-ink"
          >
            <X size={17} />
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto bg-cream/70 p-4 sm:p-6">
          {loading && (
            <div className="mx-auto flex aspect-[3/4] max-h-[68vh] w-full max-w-[420px] flex-col items-center justify-center gap-3 rounded-lg border border-line bg-paper">
              <Loader2 size={26} className="animate-spin text-ink-soft" />
              <p className="text-xs text-stone">正在把足迹排成一张海报…</p>
            </div>
          )}

          {!loading && error && (
            <div className="mx-auto flex aspect-[3/4] max-h-[68vh] w-full max-w-[420px] flex-col items-center justify-center gap-3 rounded-lg border border-dashed border-line bg-paper px-6 text-center">
              <p className="text-sm font-semibold">海报生成失败</p>
              <p className="text-[11px] leading-relaxed text-stone">{error}</p>
              <button
                type="button"
                onClick={() => setAttempt((current) => current + 1)}
                className="btn-outline btn-sm mt-1"
              >
                <RefreshCw size={13} /> 重试
              </button>
            </div>
          )}

          {!loading && !error && result && (
            <img
              src={result.dataUrl}
              alt="我的旅行足迹海报"
              className="mx-auto max-h-[68vh] w-auto rounded-lg shadow-[0_18px_50px_rgba(0,0,0,0.18)]"
            />
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line px-5 py-3.5">
          <p className="max-w-md text-[10.5px] leading-relaxed text-stone">
            {data.qrUrl
              ? "海报右下角的二维码可以直接打开你的公开足迹地图，方便分享给朋友。"
              : "当前足迹地图仅自己可见，海报未附二维码；在设置里公开后重新生成即可。"}
          </p>
          <div className="flex items-center gap-2">
            <button type="button" onClick={onClose} className="btn-ghost btn-sm">
              关闭
            </button>
            <button
              type="button"
              onClick={() => void share()}
              disabled={!result || sharing}
              className="btn-outline btn-sm"
            >
              {sharing ? <Loader2 size={14} className="animate-spin" /> : <Share2 size={14} />}
              {sharing ? "分享中…" : "系统分享"}
            </button>
            <button
              type="button"
              onClick={download}
              disabled={!result}
              className="btn-primary btn-sm"
            >
              <Download size={14} />
              保存海报
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
