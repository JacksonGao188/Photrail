import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { Check, Copy, Loader2, Navigation, QrCode, Smartphone, X } from "lucide-react";
import type { Waypoint } from "@photrail/shared";
import { amapNavigationUrl, copyText, waypointAddress } from "@/lib/route";
import { useToast } from "@/components/Toast";
import { useLocale } from "@/i18n/LocaleContext";

interface AmapSendDialogProps {
  point: Waypoint | null;
  city?: string;
  mode?: string;
  onClose: () => void;
}

/** 生成高德导航二维码，手机扫码即可在 App 中打开并开始导航。 */
export function AmapSendDialog({ point, city, mode, onClose }: AmapSendDialogProps) {
  const { toast } = useToast();
  const { t } = useLocale();
  const [qr, setQr] = useState("");
  const [copied, setCopied] = useState(false);
  const [failed, setFailed] = useState(false);

  const url = point ? amapNavigationUrl(point, mode, city) : "";

  useEffect(() => {
    if (!point) return;
    let cancelled = false;
    setQr("");
    setFailed(false);
    QRCode.toDataURL(url, {
      width: 240,
      margin: 1,
      errorCorrectionLevel: "M",
      color: { dark: "#1c1b18", light: "#ffffff" },
    })
      .then((data) => {
        if (!cancelled) setQr(data);
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [point, url]);

  useEffect(() => {
    if (!point) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [point, onClose]);

  if (!point) return null;

  async function handleCopy() {
    try {
      await copyText(url);
      setCopied(true);
      toast(t("guideRoute.amapDialog.copiedToast"), "success");
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      toast(t("guideRoute.amapDialog.copyFailedToast"), "error");
    }
  }

  return (
    <div
      className="fixed inset-0 z-[80] flex items-end justify-center bg-ink/45 p-0 backdrop-blur-sm sm:items-center sm:p-6"
      role="presentation"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="amap-send-title"
        className="w-full max-w-sm rounded-t-2xl border border-line bg-paper p-5 shadow-2xl sm:rounded-2xl sm:p-6"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="kicker flex items-center gap-1.5">
              <Smartphone size={11} /> Send to phone
            </p>
            <h2 id="amap-send-title" className="display mt-2 text-lg font-medium">
              {t("guideRoute.amapDialog.title")}
            </h2>
          </div>
          <button type="button" onClick={onClose} className="btn-ghost -mr-2 -mt-1 p-2" aria-label={t("guideRoute.amapDialog.closeAria")}>
            <X size={16} />
          </button>
        </div>

        <div className="mt-4 rounded-xl border border-line bg-cream/50 p-3">
          <p className="truncate text-sm font-medium">{point.name}</p>
          <p className="mt-1 line-clamp-2 text-[11px] leading-relaxed text-stone">
            {waypointAddress(point, city)}
          </p>
        </div>

        <div className="mt-4 flex justify-center rounded-xl border border-dashed border-line bg-white p-4">
          {failed ? (
            <div className="flex h-[210px] flex-col items-center justify-center text-center">
              <QrCode size={28} className="text-stone" />
              <p className="mt-2 text-xs text-stone">{t("guideRoute.amapDialog.qrFailed")}</p>
            </div>
          ) : qr ? (
            <img src={qr} alt={t("guideRoute.amapDialog.qrAlt", { name: point.name })} className="h-[210px] w-[210px]" />
          ) : (
            <div className="flex h-[210px] items-center justify-center">
              <Loader2 size={20} className="animate-spin text-stone" />
            </div>
          )}
        </div>

        <p className="mt-3 text-center text-[10px] leading-relaxed text-stone">
          {t("guideRoute.amapDialog.scanHint")}
        </p>

        <div className="mt-4 grid grid-cols-2 gap-2">
          <button type="button" onClick={handleCopy} className="btn-outline btn-sm">
            {copied ? <Check size={13} className="text-ink-soft" /> : <Copy size={13} />}
            {copied ? t("guideRoute.common.copied") : t("guideRoute.amapDialog.copyLink")}
          </button>
          <a href={url} target="_blank" rel="noreferrer" className="btn-coral btn-sm justify-center">
            <Navigation size={13} />
            {t("guideRoute.amapDialog.openWeb")}
          </a>
        </div>
      </div>
    </div>
  );
}
