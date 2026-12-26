import { memo, useEffect, useMemo, useRef, useState } from "react";
import { MapPin, Navigation } from "lucide-react";
import { cn, gradientFor, parsePolyline } from "@/lib/utils";
import { useLocale } from "@/i18n/LocaleContext";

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
  /** 交通方式；提供时会在缺少真实路线折线的情况下调用高德路径规划绘制道路线路 */
  routeMode?: string;
  /** 城市名，公交/地铁规划需要 */
  city?: string;
  /** 点击编号标记时触发，用于展示地点详情与导航操作 */
  onPointClick?: (index: number) => void;
}

const AMAP_KEY = import.meta.env.VITE_AMAP_KEY as string | undefined;
const AMAP_SECURITY = import.meta.env.VITE_AMAP_SECURITY_CODE as string | undefined;

// 地图固定使用暗夜配色：无论明暗主题，底图与路线都保持暗色。
const MAP_STYLE_DARK = "amap://styles/dark";
const ACCENT_DARK = "#ededed";

type LngLat = [number, number];
type RouteServiceKind = "driving" | "walking" | "riding" | "transfer";

/** 与后端 amapDirectionMode 保持一致：只有这些方式有真实道路/公共交通线路。 */
const ROUTE_SERVICES: Record<string, { kind: RouteServiceKind; plugin: string }> = {
  walking: { kind: "walking", plugin: "AMap.Walking" },
  cycling: { kind: "riding", plugin: "AMap.Riding" },
  bus: { kind: "transfer", plugin: "AMap.Transfer" },
  transit: { kind: "transfer", plugin: "AMap.Transfer" },
  motorcycle: { kind: "driving", plugin: "AMap.Driving" },
  taxi: { kind: "driving", plugin: "AMap.Driving" },
  car: { kind: "driving", plugin: "AMap.Driving" },
  driving: { kind: "driving", plugin: "AMap.Driving" },
};

function routeServiceFor(mode?: string): { kind: RouteServiceKind; plugin: string } | null {
  return (mode && ROUTE_SERVICES[mode]) || null;
}

interface RouteServiceResult {
  routes?: { steps?: { path?: unknown }[] }[];
  plans?: {
    path?: unknown;
    segments?: {
      walking?: { steps?: { path?: unknown }[] };
      transit?: { lines?: { path?: unknown }[] };
      bus?: { buslines?: { path?: unknown }[] };
    }[];
  }[];
}

/** 高德返回的 path 可能是 [lng, lat] 数组、LngLat 对象或 {lng, lat}，统一成 [lng, lat]。 */
function normalizePath(raw: unknown): LngLat[] {
  if (!Array.isArray(raw)) return [];
  const out: LngLat[] = [];
  for (const item of raw) {
    if (Array.isArray(item) && item.length >= 2) {
      const lng = Number(item[0]);
      const lat = Number(item[1]);
      if (Number.isFinite(lng) && Number.isFinite(lat)) out.push([lng, lat]);
      continue;
    }
    if (!item || typeof item !== "object") continue;
    const candidate = item as { getLng?: () => number; getLat?: () => number; lng?: number; lat?: number };
    const lng = typeof candidate.getLng === "function" ? candidate.getLng() : Number(candidate.lng);
    const lat = typeof candidate.getLat === "function" ? candidate.getLat() : Number(candidate.lat);
    if (Number.isFinite(lng) && Number.isFinite(lat)) out.push([lng, lat]);
  }
  return out;
}

function dedupePath(path: LngLat[]): LngLat[] {
  const out: LngLat[] = [];
  for (const coord of path) {
    const last = out[out.length - 1];
    if (!last || last[0] !== coord[0] || last[1] !== coord[1]) out.push(coord);
  }
  return out;
}

function extractRoutePath(result: unknown, kind: RouteServiceKind): LngLat[] {
  const data = result as RouteServiceResult | null;
  const out: LngLat[] = [];
  if (kind === "transfer") {
    const plan = data?.plans?.[0];
    for (const segment of plan?.segments ?? []) {
      for (const step of segment.walking?.steps ?? []) out.push(...normalizePath(step.path));
      for (const line of segment.transit?.lines ?? []) out.push(...normalizePath(line.path));
      for (const line of segment.bus?.buslines ?? []) out.push(...normalizePath(line.path));
    }
    if (out.length === 0) out.push(...normalizePath(plan?.path));
    return dedupePath(out);
  }
  for (const step of data?.routes?.[0]?.steps ?? []) out.push(...normalizePath(step.path));
  return dedupePath(out);
}

/** 直接调用高德 JS API 的路径规划（不渲染服务自带覆盖物），只取回线路坐标。 */
function searchRouteLeg(
  AMap: AmapNamespace,
  kind: RouteServiceKind,
  from: MapPoint,
  to: MapPoint,
  city?: string,
): Promise<LngLat[] | null> {
  return new Promise((resolve) => {
    if (kind === "transfer" && !city) {
      resolve(null);
      return;
    }
    const constructorName = `${kind[0].toUpperCase()}${kind.slice(1)}`;
    const namespace = AMap as unknown as Record<string, new (opts: Record<string, unknown>) => unknown>;
    let service: { search: (...args: unknown[]) => void };
    try {
      const options: Record<string, unknown> = { hideMarkers: true, policy: 0 };
      if (kind === "transfer") {
        options.city = city;
        options.cityd = city;
      }
      service = new namespace[constructorName](options) as { search: (...args: unknown[]) => void };
      if (typeof service.search !== "function") throw new Error("route service unavailable");
    } catch {
      resolve(null);
      return;
    }
    const timer = window.setTimeout(() => resolve(null), 6000);
    try {
      service.search([from.lng, from.lat], [to.lng, to.lat], (status: string, result: unknown) => {
        window.clearTimeout(timer);
        if (status !== "complete") {
          resolve(null);
          return;
        }
        const path = extractRoutePath(result, kind);
        resolve(path.length > 1 ? path : null);
      });
    } catch {
      window.clearTimeout(timer);
      resolve(null);
    }
  });
}

/** 逐段规划后拼接成一条完整线路；任一段失败时该段回退为直线连接。 */
async function resolveRoutePath(
  AMap: AmapNamespace,
  kind: RouteServiceKind,
  points: MapPoint[],
  city?: string,
): Promise<LngLat[] | null> {
  const legs = await Promise.all(
    points.slice(1).map((to, i) => searchRouteLeg(AMap, kind, points[i], to, city)),
  );
  let realLegs = 0;
  const path: LngLat[] = [];
  legs.forEach((leg, i) => {
    if (leg) realLegs += 1;
    path.push(...(leg ?? [[points[i].lng, points[i].lat], [points[i + 1].lng, points[i + 1].lat]]));
  });
  return realLegs > 0 ? dedupePath(path) : null;
}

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
function MapViewImpl({
  points,
  polyline,
  className,
  zoom = 13,
  showRoute = true,
  routeMode,
  city,
  onPointClick,
}: MapViewProps) {
  const { locale, t } = useLocale();
  const containerRef = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);
  const clickRef = useRef(onPointClick);
  clickRef.current = onPointClick;

  // 用数据签名而不是数组引用做依赖：父组件重渲染但地图数据没变时，不销毁重建地图实例。
  // 主题不参与签名：地图固定暗色，切换明暗无需重建地图。
  const dataKey = useMemo(
    () =>
      JSON.stringify([
        points.map((p) => [p.lng, p.lat, p.label]),
        polyline,
        zoom,
        showRoute,
        routeMode,
        city,
        locale,
      ]),
    [points, polyline, zoom, showRoute, routeMode, city, locale],
  );

  // 地图固定暗色，主题切换不需要换肤或换色，因此不必订阅主题变化。

  useEffect(() => {
    const container = containerRef.current;
    const handlePointClick = (event: MouseEvent) => {
      const target = event.target as HTMLElement | null;
      const marker = target?.closest?.("[data-photrail-point]") as HTMLElement | null;
      if (!marker) return;
      const index = Number(marker.dataset.photrailPoint);
      if (Number.isInteger(index)) clickRef.current?.(index);
    };
    container?.addEventListener("click", handlePointClick);

    if (!AMAP_KEY || points.length === 0) {
      return () => container?.removeEventListener("click", handlePointClick);
    }
    let cancelled = false;
    let map: AnyMap | null = null;
    let overlays: { setMap: (m: unknown) => void }[] = [];

    const service = routeServiceFor(routeMode);

    async function init() {
      try {
        window._AMapSecurityConfig = { securityJsCode: AMAP_SECURITY || "" };
        const { default: AMapLoader } = await import("@amap/amap-jsapi-loader");
        const plugins = ["AMap.Scale", "AMap.ToolBar"];
        if (service && showRoute && points.length > 1) plugins.push(service.plugin);
        const AMap = (await AMapLoader.load({
          key: AMAP_KEY as string,
          version: "2.0",
          plugins,
        })) as AmapNamespace;

        if (cancelled || !containerRef.current) return;
        map = new AMap.Map(containerRef.current, {
          zoom,
          center: [points[0].lng, points[0].lat],
          mapStyle: MAP_STYLE_DARK,
          viewMode: "2D",
          resizeEnable: true,
        });
        const markers = points.map((p, i) => {
          // 标记颜色全部取自 CSS 变量（固定暗夜配色），无需重建标记。
          const marker = new AMap.Marker({
            position: [p.lng, p.lat],
            anchor: "bottom-center",
            content: `<div data-photrail-point="${i}" style="display:flex;flex-direction:column;align-items:center;transform:translateY(2px);cursor:pointer">
              <div style="width:26px;height:26px;border-radius:999px;background:${i === 0 ? "var(--map-accent)" : "var(--map-marker-fill)"};color:${i === 0 ? "var(--map-marker-text-on-accent)" : "var(--map-marker-text)"};display:flex;align-items:center;justify-content:center;font:500 12px/1 Inter,sans-serif;box-shadow:0 4px 12px rgba(0,0,0,.25);border:2px solid var(--map-marker-border)">${i + 1}</div>
              <div style="margin-top:4px;max-width:140px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;background:var(--map-label-bg);color:var(--map-label-text);padding:2px 8px;border-radius:999px;font:500 10px/1.5 Inter,sans-serif">${escapeHTML(p.label || t("guideRoute.mapView.fallbackPoint"))}</div>
            </div>`,
          });
          marker.on("click", () => clickRef.current?.(i));
          marker.setMap(map);
          return marker;
        });

        overlays = [...markers] as { setMap: (m: unknown) => void }[];
        map.addControl(new AMap.Scale());

        if (!showRoute || points.length < 2) {
          // 单点用 setFitView 会被放大到最大级别，暗色底图上只剩黑色，
          // 保持传入的默认层级即可。
          if (points.length === 1) {
            map.setZoom(zoom);
            map.setCenter([points[0].lng, points[0].lat]);
          } else {
            map.setFitView(markers);
          }
          return;
        }

        // 后端已返回真实折线（点数多于站点数）时直接使用；否则用高德路径规划补全道路线路。
        const parsed = polyline ? parsePolyline(polyline) : [];
        const fallbackPath: LngLat[] = (parsed.length > 0 ? parsed : points).map((p) => [p.lng, p.lat]);
        const needsRealRoute = Boolean(service) && parsed.length <= points.length;

        // 先按站点定位，路线返回后再整体适配一次视野
        map.setFitView(markers);
        let path = fallbackPath;
        if (needsRealRoute && service) {
          const realPath = await resolveRoutePath(AMap, service.kind, points, city);
          if (cancelled || !map) return;
          if (realPath) path = realPath;
        }
        if (cancelled || !map) return;

        const line = new AMap.Polyline({
          path,
          strokeColor: ACCENT_DARK,
          strokeWeight: 5,
          strokeOpacity: 0.85,
          lineJoin: "round",
          lineCap: "round",
          showDir: true,
        });
        line.setMap(map);
        overlays.push(line);
        map.setFitView([...markers, line]);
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
    // 依赖 dataKey 而非 points 等原始 prop：数据等价时跳过重建地图。
  }, [dataKey]);

  if (!AMAP_KEY || failed) {
    return (
      <FallbackMap
        points={points}
        className={className}
        showRoute={showRoute}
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

/**
 * props 相等时跳过渲染，避免父组件（如路线详情页的站点选中态）的无关键渲染
 * 触发地图副作用。
 */
export const MapView = memo(MapViewImpl);

/* ------------------------- 离线手绘地图 ------------------------- */

function FallbackMap({
  points,
  className,
  showRoute,
  onPointClick,
}: {
  points: MapPoint[];
  className?: string;
  showRoute?: boolean;
  onPointClick?: (index: number) => void;
}) {
  const { t } = useLocale();
  // 全部走 CSS 变量：主题切换由浏览器重绘完成，组件本身无需重渲染。
  const tone = {
    grid: "var(--map-fallback-grid)",
    contour: "var(--map-fallback-contour)",
    water: "var(--map-fallback-water)",
    casing: "var(--map-fallback-casing)",
    halo: "var(--map-fallback-halo)",
    accent: "var(--map-fallback-accent)",
    marker: "var(--map-fallback-marker)",
    markerText: "var(--map-fallback-marker-text)",
    firstMarkerText: "var(--map-fallback-first-marker-text)",
    labelBg: "var(--map-fallback-label-bg)",
    labelText: "var(--map-fallback-label-text)",
    compassCircle: "var(--map-fallback-compass-circle)",
    compassStroke: "var(--map-fallback-compass-stroke)",
    compassText: "var(--map-fallback-compass-text)",
    shadow: "var(--map-fallback-shadow)",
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
  const seed = usable.map((p) => p.label).join("-") || "photrail-map";

  return (
    <div
      className={cn(
        "grain relative overflow-hidden rounded-lg border border-line",
        className,
      )}
      style={{ background: gradientFor(seed) }}
    >
      <div className="absolute inset-0" style={{ background: "var(--map-fallback-overlay)" }} />
      <svg viewBox={`0 0 ${W} ${H}`} className="relative h-full w-full" role="img" aria-label={t("guideRoute.mapView.previewAria")}>
        <defs>
          <pattern id="grid" width="40" height="40" patternUnits="userSpaceOnUse">
            <path
              d="M 40 0 L 0 0 0 40"
              fill="none"
              style={{ stroke: tone.grid }}
              strokeWidth="0.7"
              opacity="0.55"
            />
          </pattern>
          <filter id="soft" x="-20%" y="-20%" width="140%" height="140%">
            <feDropShadow dx="0" dy="3" stdDeviation="3" style={{ floodColor: tone.shadow }} floodOpacity="0.18" />
          </filter>
        </defs>
        <rect width={W} height={H} fill="url(#grid)" />

        {/* 等高线装饰 */}
        <g fill="none" style={{ stroke: tone.contour }} strokeWidth="1" opacity="0.4">
          <path d="M-40 380 C 90 300, 120 210, 250 230 S 420 360, 560 300 760 130, 860 190" />
          <path d="M-40 420 C 110 350, 150 260, 280 280 S 440 400, 590 340 780 180, 880 240" />
          <path d="M60 -20 C 40 100, 120 160, 90 260 S 150 410, 250 470" />
          <path d="M700 -20 C 680 90, 750 140, 730 240 S 780 390, 700 480" />
        </g>

        {/* 水系 */}
        <path
          d="M-20 330 C 120 300, 170 250, 250 285 S 360 380, 470 350 610 250, 830 300"
          fill="none"
          style={{ stroke: tone.water }}
          strokeWidth="18"
          strokeLinecap="round"
          opacity="0.35"
        />

        {showRoute && coords.length > 1 && (
          <>
            <path
              d={path}
              fill="none"
              style={{ stroke: tone.casing }}
              strokeWidth="9"
              strokeLinecap="round"
              strokeLinejoin="round"
              opacity="0.9"
            />
            <path
              d={path}
              fill="none"
              style={{ stroke: tone.accent }}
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
            aria-label={t("guideRoute.mapView.viewStopAria", { index: i + 1, label: c.label || t("guideRoute.mapView.fallbackPlace") })}
            style={{ cursor: "pointer", outline: "none" }}
            onClick={() => onPointClick?.(i)}
            onKeyDown={(event) => {
              if (event.key === "Enter" || event.key === " ") {
                event.preventDefault();
                onPointClick?.(i);
              }
            }}
          >
            <title>{t("guideRoute.mapView.stopHint", { label: c.label || t("guideRoute.mapView.fallbackPoint") })}</title>
            <circle cx={c.x} cy={c.y} r="21" style={{ fill: tone.halo }} opacity="0.95" />
            <circle
              cx={c.x}
              cy={c.y}
              r="14"
              style={{ fill: i === 0 ? tone.accent : tone.marker }}
            />
            <text
              x={c.x}
              y={c.y + 4}
              textAnchor="middle"
              style={{ fill: i === 0 ? tone.firstMarkerText : tone.markerText }}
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
                  style={{ fill: tone.labelBg }}
                  opacity="0.9"
                />
                <text
                  x={Math.min(Math.max(c.x, 56), W - 56)}
                  y={c.y + 42}
                  textAnchor="middle"
                  style={{ fill: tone.labelText }}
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
          <circle r="24" style={{ fill: tone.compassCircle, stroke: tone.compassStroke }} />
          <path d="M0 -14 L5 4 L0 0 L-5 4 Z" style={{ fill: tone.accent }} />
          <text
            y="19"
            textAnchor="middle"
            fontSize="8"
            style={{ fill: tone.compassText }}
            fontFamily="Inter, sans-serif"
          >
            N
          </text>
        </g>
      </svg>

      <div className="absolute left-3 top-3 flex items-center gap-1.5 rounded-full bg-ink/85 px-3 py-1.5 text-[10px] font-medium tracking-wide text-paper backdrop-blur">
        <MapPin size={11} />
        {t("guideRoute.mapView.mapPreview")}
      </div>
      <div className="absolute bottom-3 left-3 flex items-center gap-1.5 rounded-full bg-paper/80 px-3 py-1.5 text-[10px] text-stone backdrop-blur">
        <Navigation size={11} />
        {t("guideRoute.mapView.configureKey")}
      </div>
      {onPointClick && (
        <div className="absolute bottom-3 right-3 flex items-center gap-1.5 rounded-full bg-ink/80 px-3 py-1.5 text-[10px] text-paper backdrop-blur">
          <MapPin size={11} />
          {t("guideRoute.mapView.clickMarker")}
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
  setZoom: (zoom: number) => void;
  setCenter: (center: [number, number]) => void;
  addControl: (control: unknown) => void;
  setMapStyle: (style: string) => void;
}

interface AmapPolyline {
  setMap: (m: unknown) => void;
  setOptions: (opts: { strokeColor: string }) => void;
}

interface AmapNamespace {
  Map: new (el: HTMLElement, opts: Record<string, unknown>) => AnyMap & Record<string, unknown>;
  Marker: new (opts: Record<string, unknown>) => {
    setMap: (m: unknown) => void;
    on: (event: string, handler: () => void) => void;
  };
  Polyline: new (opts: Record<string, unknown>) => AmapPolyline;
  Scale: new () => unknown;
}
