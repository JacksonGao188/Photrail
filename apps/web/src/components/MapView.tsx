import { useEffect, useRef, useState } from "react";
import { MapPin, Navigation } from "lucide-react";
import { cn, gradientFor, parsePolyline } from "@/lib/utils";
import { useTheme } from "@/theme/ThemeContext";

export interface MapPoint {
  lng: number;
  lat: number;
  label?: string;
  address?: string;
}

interface MapViewProps {
  points: MapPoint[];
  polyline?: string;
  className?: string;
  /** 单点地图时的缩放级别 */
  zoom?: number;
  showRoute?: boolean;
  /** 点击编号标记时触发，用于展示地点详情与导航操作 */
  onPointClick?: (index: number) => void;
}

const AMAP_KEY = import.meta.env.VITE_AMAP_KEY as string | undefined;
const AMAP_SECURITY = import.meta.env.VITE_AMAP_SECURITY_CODE as string | undefined;

declare global {
  interface Window {
    _AMapSecurityConfig?: { securityJsCode?: string };
    AMap?: unknown;
  }
}

/**
 * 高德地图容器。未配置 Key 时自动降级为手绘地图预览，
 * 路线与站点仍然可读（离线可用）。
 */
export function MapView({
  points,
  polyline,
  className,
  zoom = 13,
  showRoute = true,
  onPointClick,
}: MapViewProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);
  const { theme } = useTheme();
  const isDark = theme === "dark";
  const clickRef = useRef(onPointClick);
  clickRef.current = onPointClick;

  useEffect(() => {
    const container = containerRef.current;
    const handlePointClick = (event: MouseEvent) => {
      const target = event.target as HTMLElement | null;
      const marker = target?.closest?.("[data-trailog-point]") as HTMLElement | null;
      if (!marker) return;
      const index = Number(marker.dataset.trailogPoint);
      if (Number.isInteger(index)) clickRef.current?.(index);
    };
    container?.addEventListener("click", handlePointClick);

    if (!AMAP_KEY || points.length === 0) {
      return () => container?.removeEventListener("click", handlePointClick);
    }
    const accent = isDark ? "#f472b6" : "#e1306c";
    const markerFill = isDark ? "#35332c" : "#1c1b18";
    const markerBorder = isDark ? "#ece8df" : "#fbfaf6";
    const labelBackground = isDark ? "rgba(236,232,223,.92)" : "rgba(28,27,24,.82)";
    const labelColor = isDark ? "#1c1b18" : "#fbfaf6";
    let cancelled = false;
    let map: AnyMap | null = null;
    let overlays: { setMap: (m: unknown) => void }[] = [];

    async function init() {
      try {
        window._AMapSecurityConfig = { securityJsCode: AMAP_SECURITY || "" };
        const { default: AMapLoader } = await import("@amap/amap-jsapi-loader");
        const AMap = (await AMapLoader.load({
          key: AMAP_KEY as string,
          version: "2.0",
          plugins: ["AMap.Scale", "AMap.ToolBar"],
        })) as AmapNamespace;

        if (cancelled || !containerRef.current) return;
        map = new AMap.Map(containerRef.current, {
          zoom,
          center: [points[0].lng, points[0].lat],
          mapStyle: isDark ? "amap://styles/dark" : "amap://styles/whitesmoke",
          viewMode: "2D",
          resizeEnable: true,
        });
        const markers = points.map((p, i) => {
          const marker = new AMap.Marker({
            position: [p.lng, p.lat],
            anchor: "bottom-center",
            content: `<div data-trailog-point="${i}" style="display:flex;flex-direction:column;align-items:center;transform:translateY(2px);cursor:pointer">
              <div style="width:26px;height:26px;border-radius:999px;background:${i === 0 ? accent : markerFill};color:${i === 0 && isDark ? "#1c1b18" : "#fff"};display:flex;align-items:center;justify-content:center;font:600 12px/1 Inter,sans-serif;box-shadow:0 4px 12px rgba(0,0,0,.25);border:2px solid ${markerBorder}">${i + 1}</div>
              <div style="margin-top:4px;max-width:140px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;background:${labelBackground};color:${labelColor};padding:2px 8px;border-radius:999px;font:500 10px/1.5 Inter,sans-serif">${escapeHTML(p.label || "站点")}</div>
            </div>`,
          });
          marker.on("click", () => clickRef.current?.(i));
          marker.setMap(map);
          return marker;
        });

        const fitTargets: unknown[] = [...markers];
        if (showRoute && points.length > 1) {
          const path = polyline ? parsePolyline(polyline).map((p) => [p.lng, p.lat]) : points.map((p) => [p.lng, p.lat]);
          const line = new AMap.Polyline({
            path,
            strokeColor: accent,
            strokeWeight: 5,
            strokeOpacity: 0.85,
            lineJoin: "round",
            lineCap: "round",
            showDir: true,
          });
          line.setMap(map);
          fitTargets.push(line);
        }
        overlays = fitTargets as { setMap: (m: unknown) => void }[];

        map.setFitView(fitTargets);
        map.addControl(new AMap.Scale());
      } catch {
        if (!cancelled) setFailed(true);
      }
    }

    init();
    return () => {
      cancelled = true;
      container?.removeEventListener("click", handlePointClick);
      overlays.forEach((o) => o.setMap(null));
      map?.destroy();
    };
  }, [points, polyline, zoom, showRoute, isDark]);

  if (!AMAP_KEY || failed) {
    return (
      <FallbackMap
        points={points}
        className={className}
        showRoute={showRoute}
        isDark={isDark}
        onPointClick={onPointClick}
      />
    );
  }

  return (
    <div className={cn("relative overflow-hidden rounded-lg border border-line bg-mist", className)}>
      <div ref={containerRef} className="h-full w-full" />
    </div>
  );
}

/* ------------------------- 离线手绘地图 ------------------------- */

function FallbackMap({
  points,
  className,
  showRoute,
  isDark,
  onPointClick,
}: {
  points: MapPoint[];
  className?: string;
  showRoute?: boolean;
  isDark: boolean;
  onPointClick?: (index: number) => void;
}) {
  const tone = isDark
    ? {
        grid: "#35362f",
        contour: "#3b3a30",
        water: "#3d585c",
        casing: "#141412",
        halo: "#ece8df",
        accent: "#f472b6",
        labelBg: "#ece8df",
        labelText: "#1c1b18",
        compassCircle: "#1a1a17",
        compassStroke: "#3b3933",
        compassText: "#938d82",
        shadow: "#000000",
      }
    : {
        grid: "#d8d2c4",
        contour: "#c8b998",
        water: "#9cb9bd",
        casing: "#fbfaf6",
        halo: "#fbfaf6",
        accent: "#e1306c",
        labelBg: "#1c1b18",
        labelText: "#fbfaf6",
        compassCircle: "#fbfaf6",
        compassStroke: "#d8d2c4",
        compassText: "#8a8479",
        shadow: "#1b1917",
      };
  const W = 800;
  const H = 460;
  const pad = 110;

  const usable = points.filter((p) => Number.isFinite(p.lng) && Number.isFinite(p.lat));
  const lngs = usable.map((p) => p.lng);
  const lats = usable.map((p) => p.lat);
  const minLng = Math.min(...lngs);
  const maxLng = Math.max(...lngs);
  const minLat = Math.min(...lats);
  const maxLat = Math.max(...lats);
  const spanLng = Math.max(maxLng - minLng, 0.004);
  const spanLat = Math.max(maxLat - minLat, 0.004);

  const coords = usable.map((p) => ({
    x: pad + ((p.lng - minLng) / spanLng) * (W - pad * 2),
    y: H - pad - ((p.lat - minLat) / spanLat) * (H - pad * 2),
    label: p.label,
  }));

  const path = coords.map((c, i) => `${i === 0 ? "M" : "L"} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`).join(" ");
  const seed = usable.map((p) => p.label).join("-") || "trailog-map";

  return (
    <div
      className={cn(
        "grain relative overflow-hidden rounded-lg border border-line",
        className,
      )}
      style={{ background: gradientFor(seed) }}
    >
      <div className={cn("absolute inset-0", isDark ? "bg-[#151614]/90" : "bg-[#f3eee3]/88")} />
      <svg viewBox={`0 0 ${W} ${H}`} className="relative h-full w-full" role="img" aria-label="路线地图预览">
        <defs>
          <pattern id="grid" width="40" height="40" patternUnits="userSpaceOnUse">
            <path d="M 40 0 L 0 0 0 40" fill="none" stroke={tone.grid} strokeWidth="0.7" opacity="0.55" />
          </pattern>
          <filter id="soft" x="-20%" y="-20%" width="140%" height="140%">
            <feDropShadow dx="0" dy="3" stdDeviation="3" floodColor={tone.shadow} floodOpacity="0.18" />
          </filter>
        </defs>
        <rect width={W} height={H} fill="url(#grid)" />

        {/* 等高线装饰 */}
        <g fill="none" stroke={tone.contour} strokeWidth="1" opacity="0.4">
          <path d="M-40 380 C 90 300, 120 210, 250 230 S 420 360, 560 300 760 130, 860 190" />
          <path d="M-40 420 C 110 350, 150 260, 280 280 S 440 400, 590 340 780 180, 880 240" />
          <path d="M60 -20 C 40 100, 120 160, 90 260 S 150 410, 250 470" />
          <path d="M700 -20 C 680 90, 750 140, 730 240 S 780 390, 700 480" />
        </g>

        {/* 水系 */}
        <path
          d="M-20 330 C 120 300, 170 250, 250 285 S 360 380, 470 350 610 250, 830 300"
          fill="none"
          stroke={tone.water}
          strokeWidth="18"
          strokeLinecap="round"
          opacity="0.35"
        />

        {showRoute && coords.length > 1 && (
          <>
            <path d={path} fill="none" stroke={tone.casing} strokeWidth="9" strokeLinecap="round" strokeLinejoin="round" opacity="0.9" />
            <path
              d={path}
              fill="none"
              stroke={tone.accent}
              strokeWidth="4"
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeDasharray="1 9"
            />
          </>
        )}

        {coords.map((c, i) => (
          <g
            key={`${c.label}-${i}`}
            filter="url(#soft)"
            role="button"
            tabIndex={0}
            aria-label={`查看第 ${i + 1} 站 ${c.label || "地点"} 详情`}
            style={{ cursor: "pointer", outline: "none" }}
            onClick={() => onPointClick?.(i)}
            onKeyDown={(event) => {
              if (event.key === "Enter" || event.key === " ") {
                event.preventDefault();
                onPointClick?.(i);
              }
            }}
          >
            <title>{`${c.label || "站点"} · 点击查看详情`}</title>
            <circle cx={c.x} cy={c.y} r="21" fill={tone.halo} opacity="0.95" />
            <circle cx={c.x} cy={c.y} r="14" fill={i === 0 ? tone.accent : isDark ? "#3a3831" : "#1b1917"} />
            <text
              x={c.x}
              y={c.y + 4}
              textAnchor="middle"
              fill={i === 0 && isDark ? "#1c1b18" : "#fffcf6"}
              fontFamily="Inter, sans-serif"
              fontSize="11"
              fontWeight="600"
            >
              {i + 1}
            </text>
            {c.label && (
              <g>
                <rect
                  x={Math.min(Math.max(c.x - 48, 8), W - 104)}
                  y={c.y + 27}
                  width="96"
                  height="22"
                  rx="11"
                  fill={tone.labelBg}
                  opacity="0.9"
                />
                <text
                  x={Math.min(Math.max(c.x, 56), W - 56)}
                  y={c.y + 42}
                  textAnchor="middle"
                  fill={tone.labelText}
                  fontFamily="Inter, PingFang SC, sans-serif"
                  fontSize="10"
                  fontWeight="500"
                >
                  {c.label.length > 10 ? `${c.label.slice(0, 10)}…` : c.label}
                </text>
              </g>
            )}
          </g>
        ))}

        {/* 指北针 */}
        <g transform={`translate(${W - 62} 54)`} opacity="0.8">
          <circle r="24" fill={tone.compassCircle} stroke={tone.compassStroke} />
          <path d="M0 -14 L5 4 L0 0 L-5 4 Z" fill={tone.accent} />
          <text y="19" textAnchor="middle" fontSize="8" fill={tone.compassText} fontFamily="Inter, sans-serif">
            N
          </text>
        </g>
      </svg>

      <div className="absolute left-3 top-3 flex items-center gap-1.5 rounded-full bg-ink/85 px-3 py-1.5 text-[10px] font-medium tracking-wide text-paper backdrop-blur">
        <MapPin size={11} />
        地图预览
      </div>
      <div className="absolute bottom-3 left-3 flex items-center gap-1.5 rounded-full bg-paper/80 px-3 py-1.5 text-[10px] text-stone backdrop-blur">
        <Navigation size={11} />
        配置 VITE_AMAP_KEY 后启用高德地图
      </div>
      {onPointClick && (
        <div className="absolute bottom-3 right-3 flex items-center gap-1.5 rounded-full bg-ink/80 px-3 py-1.5 text-[10px] text-paper backdrop-blur">
          <MapPin size={11} />
          点击标记查看详情
        </div>
      )}
    </div>
  );
}

function escapeHTML(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

/* ------------------------- 高德最小类型定义 ------------------------- */

interface AnyMap {
  destroy: () => void;
  setFitView: (overlays: unknown[]) => void;
  addControl: (control: unknown) => void;
}

interface AmapNamespace {
  Map: new (el: HTMLElement, opts: Record<string, unknown>) => AnyMap & Record<string, unknown>;
  Marker: new (opts: Record<string, unknown>) => {
    setMap: (m: unknown) => void;
    on: (event: string, handler: () => void) => void;
  };
  Polyline: new (opts: Record<string, unknown>) => { setMap: (m: unknown) => void };
  Scale: new () => unknown;
}
