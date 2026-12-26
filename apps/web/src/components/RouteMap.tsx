import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Check, Copy, MapPin, Navigation, QrCode, Smartphone, X } from "lucide-react";
import type { Waypoint } from "@photrail/shared";
import { AmapSendDialog } from "@/components/AmapSendDialog";
import { MapView } from "@/components/MapView";
import { useToast } from "@/components/Toast";
import { amapNavigationUrl, copyText, modeLabel, waypointAddress } from "@/lib/route";
import { useLocale } from "@/i18n/LocaleContext";

interface RouteMapProps {
  waypoints: Waypoint[];
  polyline?: string;
  city?: string;
  mode?: string;
  className?: string;
}

/**
 * 路线地图 + 站点详情。点击编号标记即可查看地址、复制地址，
 * 或一键跳转高德导航 / 扫码发送到手机。
 */
function RouteMapImpl({ waypoints, polyline, city, mode, className }: RouteMapProps) {
  const { toast } = useToast();
  const { locale, t } = useLocale();
  const [active, setActive] = useState<number | null>(null);
  const [sendPoint, setSendPoint] = useState<Waypoint | null>(null);
  const [copied, setCopied] = useState(false);
  const detailRef = useRef<HTMLDivElement>(null);

  // 站点数据只在 waypoints 变化时重建，避免选中/复制等本地状态更新让 MapView 重渲染。
  const points = useMemo(
    () => waypoints.map((w) => ({ lng: w.lng, lat: w.lat, label: w.name, address: w.address })),
    [waypoints],
  );

  const onPointClick = useCallback((index: number) => setActive(index), []);
  const point = active !== null ? waypoints[active] : undefined;
  const address = point ? waypointAddress(point, city) : "";

  useEffect(() => {
    if (point) detailRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [point]);

  async function handleCopy() {
    if (!point) return;
    try {
      await copyText(address);
      setCopied(true);
      toast(t("guideRoute.common.addressCopiedAmap"), "success");
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      toast(t("guideRoute.common.copyFailedAddress"), "error");
    }
  }

  return (
    <div className={className}>
      <MapView
        points={points}
        polyline={polyline}
        showRoute
        routeMode={mode}
        city={city}
        onPointClick={onPointClick}
        className="h-[360px] w-full lg:h-[440px]"
      />

      {point ? (
        <div ref={detailRef} className="surface mt-3 scroll-mt-24 p-4">
          <div className="flex items-start gap-3">
            <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-ink text-[11px] font-semibold text-paper">
              {(active ?? 0) + 1}
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium">{point.name}</p>
                  <p className="mt-1 text-[11px] leading-relaxed text-stone">{address}</p>
                  <p className="mt-1 font-mono text-[10px] text-stone/80">
                    {point.lat.toFixed(5)}, {point.lng.toFixed(5)}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setActive(null)}
                  className="btn-ghost -mr-1 -mt-1 shrink-0 p-1.5"
                  aria-label={t("guideRoute.routeMap.collapseDetailAria")}
                >
                  <X size={14} />
                </button>
              </div>

              <div className="mt-3 flex flex-wrap gap-2">
                <button type="button" onClick={handleCopy} className="btn-outline btn-sm">
                  {copied ? <Check size={12} className="text-ink-soft" /> : <Copy size={12} />}
                  {copied ? t("guideRoute.common.copied") : t("guideRoute.common.copyAddress")}
                </button>
                <a
                  href={amapNavigationUrl(point, mode, city)}
                  target="_blank"
                  rel="noreferrer"
                  className="btn-coral btn-sm"
                >
                  <Navigation size={12} />
                  {t("guideRoute.routeMap.amapNavigate")}
                </a>
                <button type="button" onClick={() => setSendPoint(point)} className="btn-ghost btn-sm">
                  <QrCode size={12} />
                  {t("guideRoute.routeMap.sendToPhone")}
                </button>
              </div>
              <p className="mt-2 flex items-center gap-1 text-[10px] text-stone/80">
                <Smartphone size={10} />
                {t("guideRoute.routeMap.modeHint", { mode: modeLabel(mode, locale) })}
              </p>
            </div>
          </div>
        </div>
      ) : (
        <div className="mt-3 flex items-start gap-2 rounded-lg border border-dashed border-line bg-cream/35 px-3 py-2.5 text-[10px] leading-relaxed text-stone">
          <MapPin size={13} className="mt-0.5 shrink-0 text-ink-soft" />
          {t("guideRoute.routeMap.emptyHint")}
        </div>
      )}

      <AmapSendDialog point={sendPoint} city={city} mode={mode} onClose={() => setSendPoint(null)} />
    </div>
  );
}

/**
 * 页面其它区域（如帖子信息加载、toast）引起的重渲染不应传导到地图。
 */
export const RouteMap = memo(RouteMapImpl);
