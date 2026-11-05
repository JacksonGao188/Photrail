import { memo, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Globe2, LocateFixed, MapPin, Minus, Plus } from "lucide-react";
import { cn } from "@/lib/utils";
import { isDarkTheme, useThemeChange } from "@/theme/ThemeContext";

export interface FootprintCluster {
  key: string;
  lat: number;
  lng: number;
  label: string;
  city: string;
  count: number;
  /** 这个地点只有仅自己可见的旅记 */
  privateOnly: boolean;
  postIds: string[];
}

interface FootprintMapProps {
  clusters: FootprintCluster[];
  className?: string;
  onClusterClick?: (cluster: FootprintCluster) => void;
}

const AMAP_KEY = import.meta.env.VITE_AMAP_KEY as string | undefined;
const AMAP_SECURITY = import.meta.env.VITE_AMAP_SECURITY_CODE as string | undefined;

/**
 * 世界足迹地图：把每篇带定位的旅记点亮成一个光点。
 * 同一坐标（约 100 米内）的旅记在前端聚合为一个可点击的光点。
 */
function FootprintMapImpl({ clusters, className, onClusterClick }: FootprintMapProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<AnyMap | null>(null);
  const markersRef = useRef<unknown[]>([]);
  const clickRef = useRef(onClusterClick);
  clickRef.current = onClusterClick;
  const clusterRef = useRef(clusters);
  clusterRef.current = clusters;
  const isDarkRef = useRef(isDarkTheme());
  const [failed, setFailed] = useState(false);
  const [ready, setReady] = useState(false);

  const totalPosts = useMemo(
    () => clusters.reduce((sum, cluster) => sum + cluster.count, 0),
    [clusters],
  );

  // 只跟随足迹数据变化重建地图；主题切换用 setMapStyle 就地换肤。
  const dataKey = useMemo(
    () => JSON.stringify(clusters.map((c) => [c.key, c.lat, c.lng, c.count, c.privateOnly])),
    [clusters],
  );

  useEffect(() => {
    if (!AMAP_KEY) return;
    const container = containerRef.current;
    if (!container) return;

    let cancelled = false;
    let map: AnyMap | null = null;
    setReady(false);

    async function init() {
      try {
        window._AMapSecurityConfig = { securityJsCode: AMAP_SECURITY || "" };
        const { default: AMapLoader } = await import("@amap/amap-jsapi-loader");
        const AMap = (await AMapLoader.load({
          key: AMAP_KEY as string,
          version: "2.0",
          plugins: [],
        })) as unknown as AmapNamespace;

        if (cancelled || !containerRef.current) return;

        map = new AMap.Map(containerRef.current, {
          zoom: 3,
          center: [20, 25],
          mapStyle: isDarkRef.current ? "amap://styles/dark" : "amap://styles/grey",
          viewMode: "2D",
          resizeEnable: true,
        });

        const dense = clusters.length > 20;
        const markers = clusters.map((cluster, index) => {
          const marker = new AMap.Marker({
            position: [cluster.lng, cluster.lat],
            anchor: "center",
            zIndex: 20 + index,
            content: markerHTML(cluster, index, dense),
          });
          marker.on("click", () => {
            const target = clusterRef.current[index];
            if (target) clickRef.current?.(target);
          });
          marker.setMap(map);
          return marker;
        });

        mapRef.current = map;
        markersRef.current = markers;

        if (markers.length > 0) {
          map.setFitView(markers, false, [64, 64, 64, 64], 9);
        }
        if (!cancelled) setReady(true);
      } catch {
        if (!cancelled) setFailed(true);
      }
    }

    void init();
    return () => {
      cancelled = true;
      mapRef.current = null;
      markersRef.current = [];
      map?.destroy();
    };
    // 足迹数据变化时重建地图；地图实例的销毁由清理函数负责。
  }, [dataKey]);

  // 明暗主题切换只替换底图样式：不重渲染、不销毁重建，避免闪烁与缩放位置丢失。
  useThemeChange((isDark) => {
    isDarkRef.current = isDark;
    mapRef.current?.setMapStyle(isDark ? "amap://styles/dark" : "amap://styles/grey");
  });

  if (!AMAP_KEY || failed) {
    return (
      <FallbackWorldMap
        clusters={clusters}
        className={className}
        totalPosts={totalPosts}
        onClusterClick={onClusterClick}
      />
    );
  }

  function zoom(delta: number) {
    const map = mapRef.current;
    if (!map) return;
    map.setZoom(map.getZoom() + delta);
  }

  function fitFootprints() {
    const map = mapRef.current;
    if (!map) return;
    if (markersRef.current.length > 0) {
      map.setFitView(markersRef.current, false, [64, 64, 64, 64], 9);
    } else {
      map.setZoomAndCenter(3, [20, 25]);
    }
  }

  function resetWorld() {
    mapRef.current?.setZoomAndCenter(3, [20, 25]);
  }

  return (
    <div className={cn("relative overflow-hidden rounded-lg border border-line bg-mist", className)}>
      <div ref={containerRef} className="h-full w-full" />

      <div className="pointer-events-none absolute left-3 top-3 z-10 rounded-xl bg-black/65 px-3.5 py-2.5 text-white shadow-lg backdrop-blur-md">
        <p className="text-[9px] font-semibold uppercase tracking-[0.2em] text-white/55">World Footprints</p>
        <p className="mt-1 flex items-center gap-1.5 text-[11px] font-medium">
          <MapPin size={11} />
          {clusters.length} 个坐标 · {totalPosts} 篇旅记
        </p>
      </div>

      {ready && (
        <div className="absolute right-3 top-3 z-20 flex flex-col overflow-hidden rounded-lg border border-line bg-paper/95 shadow-sm backdrop-blur">
          <MapControlButton label="放大" onClick={() => zoom(1)}>
            <Plus size={15} />
          </MapControlButton>
          <MapControlButton label="缩小" onClick={() => zoom(-1)}>
            <Minus size={15} />
          </MapControlButton>
          <MapControlButton label="定位全部足迹" onClick={fitFootprints}>
            <LocateFixed size={14} />
          </MapControlButton>
          <MapControlButton label="回到世界地图" onClick={resetWorld}>
            <Globe2 size={14} />
          </MapControlButton>
        </div>
      )}

      {clusters.length === 0 && (
        <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center p-6">
          <div className="rounded-xl border border-line bg-paper/90 px-5 py-4 text-center shadow-lg backdrop-blur">
            <p className="text-sm font-semibold">还没有点亮任何坐标</p>
            <p className="mt-1 text-[11px] text-stone">发布带有定位的旅记后，这里会亮起你的足迹。</p>
          </div>
        </div>
      )}

      <div className="pointer-events-none absolute bottom-3 left-3 z-10 hidden rounded-full bg-black/55 px-3 py-1.5 text-[10px] text-white/90 backdrop-blur sm:block">
        点击光点打开旅记 · 拖动与滚轮缩放地图
      </div>
    </div>
  );
}

export const FootprintMap = memo(FootprintMapImpl);

function MapControlButton({
  label,
  onClick,
  children,
}: {
  label: string;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={label}
      className="flex h-8 w-8 items-center justify-center text-ink-soft transition hover:bg-cream hover:text-ink active:bg-mist"
    >
      {children}
    </button>
  );
}

/* ------------------------------ 标记样式 ------------------------------ */

function markerHTML(cluster: FootprintCluster, index: number, dense: boolean) {
  const label =
    cluster.count > 1
      ? `${escapeHTML(cluster.label)} · ${cluster.count} 篇`
      : escapeHTML(cluster.label);
  return `<div class="fp-marker${cluster.privateOnly ? " is-private" : ""}${dense ? " is-dense" : ""}" data-footprint-index="${index}" title="${label}">
    <span class="fp-glow"></span>
    <span class="fp-ring"></span>
    <span class="fp-core"></span>
    ${cluster.count > 1 ? `<span class="fp-count">${cluster.count}</span>` : ""}
    ${cluster.label ? `<span class="fp-label">${label}</span>` : ""}
  </div>`;
}

function escapeHTML(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

/* --------------------------- 无 Key / 失败时的降级 --------------------------- */

function FallbackWorldMap({
  clusters,
  className,
  totalPosts,
  onClusterClick,
}: {
  clusters: FootprintCluster[];
  className?: string;
  totalPosts: number;
  onClusterClick?: (cluster: FootprintCluster) => void;
}) {
  const width = 1000;
  const height = 500;
  const dense = clusters.length > 20;

  return (
    <div className={cn("relative overflow-hidden rounded-lg border border-line bg-[#080d14]", className)}>
      <svg viewBox={`0 0 ${width} ${height}`} className="h-full w-full" role="img" aria-label="世界足迹地图预览">
        <defs>
          <radialGradient id="fp-fallback-sky" cx="50%" cy="45%" r="75%">
            <stop offset="0%" stopColor="#172a3a" />
            <stop offset="55%" stopColor="#0b141d" />
            <stop offset="100%" stopColor="#05080c" />
          </radialGradient>
          <radialGradient id="fp-fallback-halo" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="rgba(244,114,182,.65)" />
            <stop offset="55%" stopColor="rgba(244,114,182,.18)" />
            <stop offset="100%" stopColor="rgba(244,114,182,0)" />
          </radialGradient>
        </defs>
        <rect width={width} height={height} fill="url(#fp-fallback-sky)" />

        {/* 经纬网 */}
        <g stroke="#7dd3fc" strokeWidth="0.6" opacity="0.14">
          {Array.from({ length: 11 }).map((_, i) => (
            <line key={`v-${i}`} x1={(i * width) / 10} y1="0" x2={(i * width) / 10} y2={height} />
          ))}
          {Array.from({ length: 5 }).map((_, i) => (
            <line key={`h-${i}`} x1="0" y1={(i * height) / 4} x2={width} y2={(i * height) / 4} />
          ))}
        </g>
        <line x1="0" y1={height / 2} x2={width} y2={height / 2} stroke="#7dd3fc" strokeWidth="0.8" opacity="0.22" />

        {clusters.map((cluster) => {
          const x = ((cluster.lng + 180) / 360) * width;
          const y = ((90 - cluster.lat) / 180) * height;
          const r = cluster.count > 1 ? 9 : 7;
          return (
            <g
              key={cluster.key}
              role="button"
              tabIndex={0}
              aria-label={`${cluster.label || "足迹"}${cluster.count > 1 ? `，${cluster.count} 篇旅记` : ""}`}
              style={{ cursor: "pointer", outline: "none" }}
              onClick={() => onClusterClick?.(cluster)}
              onKeyDown={(event) => {
                if (event.key === "Enter" || event.key === " ") {
                  event.preventDefault();
                  onClusterClick?.(cluster);
                }
              }}
            >
              <title>{cluster.label || "足迹"}</title>
              <circle cx={x} cy={y} r={r * 4} fill="url(#fp-fallback-halo)" />
              <circle
                cx={x}
                cy={y}
                r={r}
                fill={cluster.privateOnly ? "transparent" : "#f472b6"}
                stroke="#fbcfe8"
                strokeWidth={cluster.privateOnly ? 1.6 : 1}
                opacity={cluster.privateOnly ? 0.65 : 1}
              />
              <circle cx={x} cy={y} r={r + 3.5} fill="none" stroke="#f472b6" strokeWidth="1">
                <animate attributeName="r" values={`${r + 2};${r + 12}`} dur="2.6s" repeatCount="indefinite" />
                <animate attributeName="opacity" values="0.55;0" dur="2.6s" repeatCount="indefinite" />
              </circle>
              {cluster.count > 1 && (
                <text x={x + r + 3} y={y - r - 2} fill="#fbcfe8" fontSize="10" fontWeight="700">
                  {cluster.count}
                </text>
              )}
              {!dense && cluster.label && (
                <text
                  x={x}
                  y={y + r + 15}
                  textAnchor="middle"
                  fill="#e2e8f0"
                  fontSize="10"
                  fontFamily="Inter, PingFang SC, sans-serif"
                >
                  {cluster.label.length > 12 ? `${cluster.label.slice(0, 12)}…` : cluster.label}
                </text>
              )}
            </g>
          );
        })}
      </svg>

      <div className="pointer-events-none absolute left-3 top-3 rounded-xl bg-black/55 px-3.5 py-2.5 text-white backdrop-blur-md">
        <p className="text-[9px] font-semibold uppercase tracking-[0.2em] text-white/55">World Footprints</p>
        <p className="mt-1 flex items-center gap-1.5 text-[11px] font-medium">
          <MapPin size={11} />
          {clusters.length} 个坐标 · {totalPosts} 篇旅记
        </p>
      </div>

      {clusters.length === 0 && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center p-6">
          <div className="rounded-xl border border-white/10 bg-black/55 px-5 py-4 text-center text-white backdrop-blur">
            <p className="text-sm font-semibold">还没有点亮任何坐标</p>
            <p className="mt-1 text-[11px] text-white/60">发布带有定位的旅记后，这里会亮起你的足迹。</p>
          </div>
        </div>
      )}

      <div className="pointer-events-none absolute bottom-3 left-3 rounded-full bg-black/45 px-3 py-1.5 text-[10px] text-white/75 backdrop-blur">
        足迹预览 · 配置 VITE_AMAP_KEY 后启用高清世界地图
      </div>
    </div>
  );
}

/* ------------------------- 高德最小类型定义 ------------------------- */

interface AnyMap {
  destroy: () => void;
  setZoom: (zoom: number) => void;
  getZoom: () => number;
  setZoomAndCenter: (zoom: number, center: [number, number]) => void;
  setFitView: (overlays: unknown[], immediately?: boolean, avoid?: number[], maxZoom?: number) => void;
  setMapStyle: (style: string) => void;
}

interface AmapNamespace {
  Map: new (el: HTMLElement, opts: Record<string, unknown>) => AnyMap;
  Marker: new (opts: Record<string, unknown>) => {
    setMap: (m: unknown) => void;
    on: (event: string, handler: () => void) => void;
  };
}

declare global {
  interface Window {
    _AMapSecurityConfig?: { securityJsCode?: string };
  }
}
