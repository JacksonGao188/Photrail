import type { FootprintPoint } from "@photrail/shared";
import QRCode from "qrcode";
import {
  getStoredLocale,
  translate,
  type Locale,
  type MessageKey,
} from "@/i18n/LocaleContext";
import {
  loadCountryShapes,
  locateCountry,
  summarizeCountries,
  type CountryPolygon,
  type CountryShape,
} from "./countries";

type T = (key: MessageKey, vars?: Record<string, string | number>) => string;

/** 海报使用的足迹光点（已按约 100 米聚合）。 */
export interface FootprintPosterCluster {
  lat: number;
  lng: number;
  label: string;
  count: number;
}

export interface FootprintPosterData {
  username: string;
  displayName: string;
  /** 海报主标题，例如「我的旅行足迹」或「XX 的旅行足迹」 */
  title?: string;
  avatarUrl?: string;
  /** 只统计公开足迹，避免把私人手记带上可分享的海报 */
  stats: { posts: number; cities: number; places: number; countries: number };
  spanLabel: string;
  firstAt?: string | null;
  lastAt?: string | null;
  cities: { name: string; count: number }[];
  countries: { name: string; count: number }[];
  items: FootprintPoint[];
  clusters: FootprintPosterCluster[];
  /** 足迹页公开时才生成二维码 */
  qrUrl?: string;
  privateMap?: boolean;
}

export interface FootprintPosterResult {
  dataUrl: string;
  blob: Blob;
  fileName: string;
}

const W = 1080;
const H = 1440;
const PAD = 76;

const COLORS = {
  bgTop: "#05070b",
  bgMid: "#0b141e",
  bgBottom: "#070b11",
  text: "#f8fafc",
  muted: "rgba(226,232,240,0.56)",
  faint: "rgba(226,232,240,0.34)",
  line: "rgba(255,255,255,0.10)",
  pink: "#f472b6",
  pinkSoft: "#fbcfe8",
  cyan: "rgba(125,211,252,0.22)",
  coral: "#e1306c",
};

const FONT_STACK = `-apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif`;

const LOGO_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128" viewBox="0 0 128 128">
  <defs>
    <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
      <stop stop-color="#f472b6"/>
      <stop offset="1" stop-color="#e1306c"/>
    </linearGradient>
  </defs>
  <circle cx="64" cy="64" r="62" fill="url(#g)"/>
  <circle cx="64" cy="64" r="53" fill="none" stroke="rgba(255,255,255,.35)" stroke-width="2"/>
  <g transform="translate(24 24) scale(3.333)" fill="none" stroke="#ffffff" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">
    <path d="M4 16v-2.38C4 11.5 2.97 10.5 3 8c.03-2.72 1.49-6 4.5-6C9.37 2 10 3.8 10 5.5c0 3.11-2 5.66-2 8.68V16a2 2 0 1 1-4 0Z"/>
    <path d="M20 20v-2.38c0-2.12 1.03-3.12 1-5.62-.03-2.72-1.49-6-4.5-6C14.63 6 14 7.8 14 9.5c0 3.11 2 5.66 2 8.68V20a2 2 0 1 0 4 0Z"/>
    <path d="M16 17h4"/>
    <path d="M4 13h4"/>
  </g>
</svg>`;

const LOGO_DATA_URL = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(LOGO_SVG)}`;

/**
 * 生成一张 1080×1440 的足迹海报。全部在浏览器 Canvas 内绘制，
 * 不依赖服务端截图；二维码在用户公开足迹时才会出现。
 */
export async function renderFootprintPoster(
  data: FootprintPosterData,
  locale: Locale = getStoredLocale(),
): Promise<FootprintPosterResult> {
  const t: T = (key, vars) => translate(locale, key, vars);
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error(t("profile.poster.unsupported"));

  const [logo, avatar, qr, shapes] = await Promise.all([
    loadImage(LOGO_DATA_URL),
    data.avatarUrl ? loadImage(data.avatarUrl, { cacheBust: true }) : Promise.resolve(null),
    data.qrUrl
      ? QRCode.toDataURL(data.qrUrl, {
          width: 320,
          margin: 1,
          errorCorrectionLevel: "M",
          color: { dark: "#0a0a0a", light: "#ffffff" },
        })
          .then((url) => loadImage(url))
          .catch(() => null)
      : Promise.resolve(null),
    loadCountryShapes().catch(() => [] as CountryShape[]),
  ]);

  // 以海报实际加载到的国界数据重新统计，避免页面数据尚未就绪时显示 0 个国家。
  const posterCountries =
    shapes.length > 0 ? summarizeCountries(shapes, data.items, locale) : null;
  const resolved: FootprintPosterData = posterCountries
    ? {
        ...data,
        stats: { ...data.stats, countries: posterCountries.length },
        countries: posterCountries,
      }
    : data;

  drawBackground(ctx);
  drawHeader(ctx, logo, t);
  drawIdentity(ctx, resolved, avatar, t);
  drawStats(ctx, resolved, t);
  drawMapPanel(ctx, resolved, shapes, t);
  drawPlacesAndQr(ctx, resolved, qr, t);
  drawFooter(ctx, logo, t);

  const blob = await canvasToBlob(canvas, t("profile.poster.exportFailed"));
  return {
    dataUrl: canvas.toDataURL("image/png"),
    blob,
    fileName: `photrail-footprints-${safeName(data.username)}.png`,
  };
}

/* ------------------------------ 版式 ------------------------------ */

function drawBackground(ctx: CanvasRenderingContext2D) {
  const bg = ctx.createLinearGradient(0, 0, W * 0.35, H);
  bg.addColorStop(0, COLORS.bgTop);
  bg.addColorStop(0.55, COLORS.bgMid);
  bg.addColorStop(1, COLORS.bgBottom);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  const glow = ctx.createRadialGradient(W * 0.56, 860, 30, W * 0.56, 860, 560);
  glow.addColorStop(0, "rgba(244,114,182,0.16)");
  glow.addColorStop(0.45, "rgba(225,48,108,0.06)");
  glow.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 300, W, 900);

  const glow2 = ctx.createRadialGradient(W * 0.15, 250, 10, W * 0.15, 250, 420);
  glow2.addColorStop(0, "rgba(125,211,252,0.10)");
  glow2.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = glow2;
  ctx.fillRect(0, 0, W, 700);

  // 轻微颗粒，避免大面积纯色渐变出现色带
  let seed = 20260101;
  const random = () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };
  for (let i = 0; i < 1400; i += 1) {
    ctx.fillStyle = `rgba(255,255,255,${0.008 + random() * 0.022})`;
    ctx.fillRect(random() * W, random() * H, 1.2, 1.2);
  }
}

function drawHeader(ctx: CanvasRenderingContext2D, logo: HTMLImageElement | null, t: T) {
  drawLogo(ctx, logo, PAD, 70, 58);

  ctx.textAlign = "left";
  ctx.fillStyle = COLORS.text;
  ctx.font = font(700, 30);
  ctx.fillText(t("brand.wordmark"), PAD + 78, 106);

  ctx.fillStyle = COLORS.faint;
  ctx.font = font(600, 10);
  drawSpacedText(ctx, "PHOTRAIL", PAD + 79, 130, 4.5);

  ctx.textAlign = "right";
  ctx.fillStyle = COLORS.faint;
  ctx.font = font(600, 10);
  drawSpacedTextRight(ctx, "TRAVEL FOOTPRINTS", W - PAD, 106, 3.2);
  ctx.font = font(500, 11);
  ctx.fillStyle = "rgba(226,232,240,0.40)";
  ctx.fillText(t("profile.poster.tagline"), W - PAD, 132);
  ctx.textAlign = "left";

  hairline(ctx, PAD, 174, W - PAD * 2);
}

function drawIdentity(
  ctx: CanvasRenderingContext2D,
  data: FootprintPosterData,
  avatar: HTMLImageElement | null,
  t: T,
) {
  const cx = PAD + 46;
  const cy = 254;
  const radius = 46;

  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.clip();
  if (avatar) {
    drawImageCover(ctx, avatar, cx - radius, cy - radius, radius * 2, radius * 2);
  } else {
    const fallback = ctx.createLinearGradient(cx - radius, cy - radius, cx + radius, cy + radius);
    fallback.addColorStop(0, COLORS.pink);
    fallback.addColorStop(1, COLORS.coral);
    ctx.fillStyle = fallback;
    ctx.fillRect(cx - radius, cy - radius, radius * 2, radius * 2);
    ctx.fillStyle = "rgba(255,255,255,0.92)";
    ctx.font = font(700, 40);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(firstChar(data.displayName || data.username), cx, cy + 2);
    ctx.textAlign = "left";
    ctx.textBaseline = "alphabetic";
  }
  ctx.restore();

  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.strokeStyle = "rgba(244,114,182,0.65)";
  ctx.lineWidth = 3;
  ctx.stroke();

  const textX = PAD + 116;
  ctx.fillStyle = COLORS.text;
  ctx.font = font(700, 26);
  ctx.fillText(truncateText(ctx, data.displayName || `@${data.username}`, 520), textX, 244);

  ctx.fillStyle = COLORS.muted;
  ctx.font = font(500, 13);
  const joined = data.firstAt
    ? t("profile.poster.since", { date: formatDate(data.firstAt) })
    : "";
  ctx.fillText(truncateText(ctx, `@${data.username}${joined}`, 640), textX, 274);

  ctx.fillStyle = COLORS.text;
  ctx.font = font(700, 58);
  ctx.fillText(
    truncateText(ctx, data.title || t("profile.footprints.titleMine"), 860),
    PAD,
    388,
  );

  ctx.fillStyle = COLORS.muted;
  ctx.font = font(400, 16);
  ctx.fillText(t("profile.poster.subtitleLine"), PAD, 422);
}

function drawStats(ctx: CanvasRenderingContext2D, data: FootprintPosterData, t: T) {
  const values = [
    { value: String(data.stats.places), label: t("profile.footprints.stat.places") },
    { value: String(data.stats.countries), label: t("profile.footprints.stat.countries") },
    { value: String(data.stats.cities), label: t("profile.footprints.stat.cities") },
    { value: String(data.stats.posts), label: t("profile.footprints.stat.posts") },
    { value: data.spanLabel || "—", label: t("profile.footprints.stat.span") },
  ];
  const colWidth = (W - PAD * 2) / values.length;

  values.forEach((item, index) => {
    const x = PAD + index * colWidth;
    if (index > 0) {
      ctx.strokeStyle = "rgba(255,255,255,0.08)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x - 18, 482);
      ctx.lineTo(x - 18, 532);
      ctx.stroke();
    }

    let size = index === values.length - 1 ? 32 : 40;
    ctx.font = font(700, size);
    while (size > 18 && ctx.measureText(item.value).width > colWidth - 30) {
      size -= 2;
      ctx.font = font(700, size);
    }
    ctx.fillStyle = COLORS.text;
    ctx.fillText(item.value, x, 520);

    ctx.fillStyle = COLORS.muted;
    ctx.font = font(500, 12.5);
    ctx.fillText(item.label, x, 548);
  });

  hairline(ctx, PAD, 580, W - PAD * 2);
}

function drawMapPanel(
  ctx: CanvasRenderingContext2D,
  data: FootprintPosterData,
  shapes: CountryShape[],
  t: T,
) {
  const panel = { x: PAD, y: 602, w: W - PAD * 2, h: 512 };
  roundedRect(ctx, panel.x, panel.y, panel.w, panel.h, 28);
  ctx.fillStyle = "rgba(255,255,255,0.035)";
  ctx.fill();
  ctx.strokeStyle = "rgba(255,255,255,0.09)";
  ctx.lineWidth = 1;
  ctx.stroke();

  ctx.fillStyle = COLORS.text;
  ctx.font = font(600, 14);
  ctx.fillText(t("profile.poster.worldFootprints"), panel.x + 26, panel.y + 38);

  ctx.textAlign = "right";
  ctx.fillStyle = COLORS.faint;
  ctx.font = font(500, 11.5);
  ctx.fillText(
    t("profile.poster.mapSummary", {
      clusters: data.clusters.length,
      countries: data.stats.countries,
      cities: data.stats.cities,
    }),
    panel.x + panel.w - 26,
    panel.y + 38,
  );
  ctx.textAlign = "left";

  const map = { x: panel.x + 26, y: panel.y + 62, w: panel.w - 52, h: panel.h - 88 };
  const project = createProjection(map);

  // 去过的国家高亮，让地图与上方的国家统计互相呼应
  const visited = new Set<string>();
  for (const item of data.items) {
    const country = locateCountry(shapes, item.lat, item.lng);
    if (country) visited.add(country.key);
  }

  ctx.save();
  roundedRect(ctx, map.x, map.y, map.w, map.h, 16);
  ctx.clip();
  drawWorldMap(ctx, map, project, shapes, visited);
  drawRoute(ctx, data.items, project);
  drawPoints(ctx, data.clusters, project);
  drawPointLabels(ctx, data.clusters, map, project);
  ctx.restore();
}

type Projector = (lng: number, lat: number) => { x: number; y: number };

/** Natural Earth 伪圆柱投影，兼顾各国轮廓与整体观感。 */
const NE_MAX_X = Math.PI * 0.8707;
const NE_TOP = naturalEarthY(84);
const NE_BOTTOM = naturalEarthY(-58);

function naturalEarthY(lat: number): number {
  const phi = (lat * Math.PI) / 180;
  const phi2 = phi * phi;
  const phi4 = phi2 * phi2;
  return (
    phi *
    (1.007226 +
      phi2 * (0.015085 + phi4 * (-0.044475 + 0.028874 * phi2 - 0.005916 * phi4)))
  );
}

function createProjection(map: Rect): Projector {
  const worldWidth = NE_MAX_X * 2;
  const worldHeight = NE_TOP - NE_BOTTOM;
  const scale = Math.min(map.w / worldWidth, map.h / worldHeight);
  const offsetX = map.x + (map.w - worldWidth * scale) / 2;
  const offsetY = map.y + (map.h - worldHeight * scale) / 2;

  return (lng, lat) => {
    const phi = (lat * Math.PI) / 180;
    const lambda = (lng * Math.PI) / 180;
    const phi2 = phi * phi;
    const phi4 = phi2 * phi2;
    const x =
      lambda *
      (0.8707 - 0.131979 * phi2 + phi4 * (-0.013791 + phi4 * (0.003971 * phi2 - 0.001529 * phi4)));
    return {
      x: offsetX + (x + NE_MAX_X) * scale,
      y: offsetY + (NE_TOP - naturalEarthY(lat)) * scale,
    };
  };
}

/**
 * 投影后的世界轮廓（±180° 经线的弧线）。Natural Earth 在高纬度会收窄，
 * 世界轮廓只占面板矩形中间的透镜形区域；跨日界线的多边形位移副本会落进
 * 轮廓外的空白角落（例如俄罗斯的 -360° 副本出现在阿拉斯加左侧）。
 */
function traceWorldOutline(ctx: CanvasRenderingContext2D, project: Projector) {
  ctx.beginPath();
  let started = false;
  for (let lat = -58; lat <= 84; lat += 2) {
    const { x, y } = project(-180, lat);
    if (started) ctx.lineTo(x, y);
    else {
      ctx.moveTo(x, y);
      started = true;
    }
  }
  for (let lat = 84; lat >= -58; lat -= 2) {
    const { x, y } = project(180, lat);
    ctx.lineTo(x, y);
  }
  ctx.closePath();
}

function drawWorldMap(
  ctx: CanvasRenderingContext2D,
  map: Rect,
  project: Projector,
  shapes: CountryShape[],
  visited: Set<string>,
) {
  // 面板的圆角矩形比投影后的世界轮廓更宽，先裁到世界轮廓，
  // 避免跨日界线的位移副本落进左上/右上的空白角落。
  ctx.save();
  traceWorldOutline(ctx, project);
  ctx.clip();

  // 经纬网随投影弯曲，避免与国界轮廓脱节
  ctx.save();
  ctx.strokeStyle = "rgba(125,211,252,0.07)";
  ctx.lineWidth = 1;
  for (let lng = -180; lng <= 180; lng += 30) {
    ctx.beginPath();
    for (let lat = -58; lat <= 84; lat += 4) {
      const { x, y } = project(lng, lat);
      if (lat === -58) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  for (let lat = -60; lat <= 80; lat += 20) {
    ctx.beginPath();
    for (let lng = -180; lng <= 180; lng += 4) {
      const { x, y } = project(lng, lat);
      if (lng === -180) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  ctx.restore();

  if (shapes.length === 0) {
    ctx.restore();
    return;
  }

  // Natural Earth 1:110m 的真实国家/地区轮廓
  for (const shape of shapes) {
    const isVisited = visited.has(shape.key);
    for (const polygon of shape.polygons) {
      for (const shift of polygonShifts(polygon)) {
        ctx.beginPath();
        tracePolygon(ctx, polygon, shift, project);
        ctx.fillStyle = isVisited ? "rgba(244,114,182,0.17)" : "rgba(125,211,252,0.055)";
        ctx.fill("evenodd");
        ctx.strokeStyle = isVisited ? "rgba(251,207,232,0.52)" : "rgba(125,211,252,0.20)";
        ctx.lineWidth = isVisited ? 1.05 : 0.7;
        ctx.stroke();
      }
    }
  }

  // 陆地内部的细点阵纹理（一次性裁剪后统一绘制，避免重复遍历）
  ctx.save();
  ctx.beginPath();
  for (const shape of shapes) {
    for (const polygon of shape.polygons) {
      for (const shift of polygonShifts(polygon)) {
        tracePolygon(ctx, polygon, shift, project);
      }
    }
  }
  ctx.clip("evenodd");
  ctx.fillStyle = "rgba(125,211,252,0.18)";
  for (let x = map.x; x < map.x + map.w; x += 9) {
    for (let y = map.y; y < map.y + map.h; y += 9) {
      ctx.fillRect(x, y, 1.15, 1.15);
    }
  }
  ctx.restore();

  ctx.restore();
}

/** 跨 180° 经线的多边形需要在另一侧再画一份。 */
function polygonShifts(polygon: CountryPolygon): number[] {
  const shifts = [0];
  if (polygon.minLng < -180) shifts.push(360);
  if (polygon.maxLng > 180) shifts.push(-360);
  return shifts;
}

function tracePolygon(
  ctx: CanvasRenderingContext2D,
  polygon: CountryPolygon,
  shift: number,
  project: Projector,
) {
  for (const ring of polygon.rings) {
    ring.forEach(([lng, lat], index) => {
      const { x, y } = project(lng + shift, lat);
      if (index === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.closePath();
  }
}

function drawRoute(ctx: CanvasRenderingContext2D, items: FootprintPoint[], project: Projector) {
  if (items.length < 2 || items.length > 120) return;
  const ordered = [...items].reverse();
  ctx.save();
  ctx.beginPath();
  ordered.forEach((item, index) => {
    const { x, y } = project(item.lng, item.lat);
    if (index === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.setLineDash([2, 7]);
  ctx.strokeStyle = "rgba(244,114,182,0.24)";
  ctx.lineWidth = 1.2;
  ctx.stroke();
  ctx.restore();
}

function drawPoints(ctx: CanvasRenderingContext2D, clusters: FootprintPosterCluster[], project: Projector) {
  clusters.forEach((cluster) => {
    const { x, y } = project(cluster.lng, cluster.lat);
    const core = 3.4 + Math.min(cluster.count, 6) * 0.5;

    const glow = ctx.createRadialGradient(x, y, 0, x, y, core * 6.5);
    glow.addColorStop(0, "rgba(244,114,182,0.55)");
    glow.addColorStop(0.4, "rgba(244,114,182,0.18)");
    glow.addColorStop(1, "rgba(244,114,182,0)");
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(x, y, core * 6.5, 0, Math.PI * 2);
    ctx.fill();

    ctx.beginPath();
    ctx.arc(x, y, core + 4.5, 0, Math.PI * 2);
    ctx.strokeStyle = "rgba(251,207,232,0.38)";
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(x, y, core, 0, Math.PI * 2);
    ctx.fillStyle = COLORS.pink;
    ctx.fill();
    ctx.strokeStyle = "rgba(255,255,255,0.9)";
    ctx.lineWidth = 1;
    ctx.stroke();
  });
}

function drawPointLabels(
  ctx: CanvasRenderingContext2D,
  clusters: FootprintPosterCluster[],
  map: Rect,
  project: Projector,
) {
  const top = [...clusters]
    .filter((cluster) => cluster.label)
    .sort((a, b) => b.count - a.count)
    .slice(0, 5);
  const placed: Rect[] = [];

  top.forEach((cluster) => {
    const { x, y } = project(cluster.lng, cluster.lat);
    const text = cluster.count > 1 ? `${cluster.label} · ${cluster.count}` : cluster.label;
    ctx.font = font(600, 11.5);
    const textWidth = Math.min(ctx.measureText(text).width, 150);
    const boxWidth = textWidth + 18;
    const boxHeight = 22;
    const boxX = clamp(x - boxWidth / 2, map.x + 4, map.x + map.w - boxWidth - 4);
    let boxY = y - 30;
    if (boxY < map.y + 4) boxY = y + 17;
    boxY = clamp(boxY, map.y + 4, map.y + map.h - boxHeight - 4);
    const box = { x: boxX, y: boxY, w: boxWidth, h: boxHeight };

    // 城市密集时（例如长三角）只保留不重叠的标签，避免文字糊成一团
    const overlaps = placed.some(
      (item) =>
        box.x < item.x + item.w &&
        box.x + box.w > item.x &&
        box.y < item.y + item.h &&
        box.y + box.h > item.y,
    );
    if (overlaps) return;
    placed.push(box);

    roundedRect(ctx, boxX, boxY, boxWidth, boxHeight, 6);
    ctx.fillStyle = "rgba(7,12,19,0.82)";
    ctx.fill();
    ctx.strokeStyle = "rgba(244,114,182,0.35)";
    ctx.lineWidth = 0.8;
    ctx.stroke();

    ctx.fillStyle = COLORS.pinkSoft;
    ctx.fillText(truncateText(ctx, text, 150), boxX + 9, boxY + 15);
  });
}

function drawPlacesAndQr(
  ctx: CanvasRenderingContext2D,
  data: FootprintPosterData,
  qr: HTMLImageElement | null,
  t: T,
) {
  const qrZoneLeft = data.privateMap ? W - PAD - 250 : W - PAD - 140;
  const maxChipX = qrZoneLeft - 24;
  const hasCountries = data.countries.length > 0;

  if (hasCountries) {
    ctx.fillStyle = COLORS.faint;
    ctx.font = font(600, 10);
    drawSpacedText(ctx, "COUNTRIES", PAD, 1136, 3.4);
    drawChipRow(
      ctx,
      data.countries.map((country) => `${country.name}  ${country.count}`),
      1150,
      maxChipX,
      5,
    );
  }

  const cityLabelY = hasCountries ? 1196 : 1148;
  const cityChipY = hasCountries ? 1210 : 1164;
  const dateY = hasCountries ? 1264 : 1236;

  ctx.fillStyle = COLORS.faint;
  ctx.font = font(600, 10);
  drawSpacedText(ctx, "CITIES", PAD, cityLabelY, 3.4);

  if (data.cities.length === 0) {
    ctx.fillStyle = COLORS.muted;
    ctx.font = font(500, 13);
    ctx.fillText(t("profile.poster.noPublicCities"), PAD, cityChipY + 21);
  } else {
    drawChipRow(
      ctx,
      data.cities.map((city) => `${city.name}  ${city.count}`),
      cityChipY,
      maxChipX,
      6,
    );
  }

  ctx.fillStyle = COLORS.muted;
  ctx.font = font(500, 12);
  const range =
    data.firstAt && data.lastAt
      ? t("profile.poster.range", {
          first: formatDate(data.firstAt),
          last: formatDate(data.lastAt),
        })
      : t("profile.poster.awaitNextTrip");
  ctx.fillText(range, PAD, dateY);

  if (data.privateMap) {
    const card = { x: W - PAD - 250, y: 1136, w: 250, h: 92 };
    roundedRect(ctx, card.x, card.y, card.w, card.h, 14);
    ctx.fillStyle = "rgba(255,255,255,0.05)";
    ctx.fill();
    ctx.strokeStyle = "rgba(255,255,255,0.10)";
    ctx.stroke();

    ctx.fillStyle = "rgba(226,232,240,0.86)";
    ctx.font = font(600, 12);
    ctx.fillText(t("profile.poster.privateMap"), card.x + 16, card.y + 32);
    ctx.fillStyle = COLORS.faint;
    ctx.font = font(500, 10.5);
    ctx.fillText(t("profile.poster.noQr"), card.x + 16, card.y + 52);
    ctx.fillText(t("profile.poster.publicQrHint"), card.x + 16, card.y + 70);
    return;
  }

  if (!qr) return;

  const card = { x: W - PAD - 140, y: 1132, w: 140, h: 140 };
  roundedRect(ctx, card.x, card.y, card.w, card.h, 16);
  ctx.fillStyle = "#ffffff";
  ctx.fill();
  ctx.drawImage(qr, card.x + 12, card.y + 12, card.w - 24, card.h - 24);

  ctx.textAlign = "center";
  ctx.fillStyle = COLORS.faint;
  ctx.font = font(500, 10.5);
  ctx.fillText(t("profile.poster.scanQr"), card.x + card.w / 2, card.y + card.h + 20);
  ctx.textAlign = "left";
}

function drawChipRow(
  ctx: CanvasRenderingContext2D,
  labels: string[],
  y: number,
  maxX: number,
  limit: number,
) {
  let x = PAD;
  const height = 30;
  for (const label of labels.slice(0, limit)) {
    ctx.font = font(600, 13);
    const width = ctx.measureText(label).width + 28;
    if (x + width > maxX) break;
    roundedRect(ctx, x, y, width, height, 15);
    ctx.fillStyle = "rgba(255,255,255,0.06)";
    ctx.fill();
    ctx.strokeStyle = "rgba(255,255,255,0.10)";
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = "rgba(226,232,240,0.86)";
    ctx.fillText(label, x + 14, y + 20);
    x += width + 8;
  }
}

function drawFooter(ctx: CanvasRenderingContext2D, logo: HTMLImageElement | null, t: T) {
  hairline(ctx, PAD, 1320, W - PAD * 2);

  drawLogo(ctx, logo, PAD, 1342, 36);

  ctx.fillStyle = COLORS.text;
  ctx.font = font(700, 17);
  ctx.fillText(t("profile.poster.footerBrand"), PAD + 50, 1358);

  ctx.fillStyle = COLORS.faint;
  ctx.font = font(500, 11);
  ctx.fillText(t("profile.poster.footerTagline"), PAD + 50, 1378);

  ctx.textAlign = "right";
  ctx.fillStyle = "rgba(226,232,240,0.34)";
  ctx.font = font(500, 10);
  ctx.fillText("TRAVEL FAR · REMEMBER WELL", W - PAD, 1358);
  ctx.fillStyle = "rgba(226,232,240,0.24)";
  ctx.fillText(
    t("profile.poster.generatedAt", { date: formatDate(new Date().toISOString()) }),
    W - PAD,
    1378,
  );
  ctx.textAlign = "left";
}

/* ------------------------------ 绘制工具 ------------------------------ */

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

function drawLogo(
  ctx: CanvasRenderingContext2D,
  logo: HTMLImageElement | null,
  x: number,
  y: number,
  size: number,
) {
  if (logo) {
    ctx.drawImage(logo, x, y, size, size);
    return;
  }
  const gradient = ctx.createLinearGradient(x, y, x + size, y + size);
  gradient.addColorStop(0, COLORS.pink);
  gradient.addColorStop(1, COLORS.coral);
  ctx.fillStyle = gradient;
  ctx.beginPath();
  ctx.arc(x + size / 2, y + size / 2, size / 2, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "rgba(255,255,255,0.75)";
  ctx.lineWidth = Math.max(1.5, size * 0.05);
  ctx.beginPath();
  ctx.arc(x + size / 2, y + size / 2, size * 0.3, 0, Math.PI * 2);
  ctx.stroke();
}

function drawImageCover(
  ctx: CanvasRenderingContext2D,
  image: HTMLImageElement,
  x: number,
  y: number,
  width: number,
  height: number,
) {
  const scale = Math.max(width / image.width, height / image.height);
  const drawWidth = image.width * scale;
  const drawHeight = image.height * scale;
  ctx.drawImage(image, x + (width - drawWidth) / 2, y + (height - drawHeight) / 2, drawWidth, drawHeight);
}

function roundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
) {
  const r = Math.min(radius, width / 2, height / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + width - r, y);
  ctx.quadraticCurveTo(x + width, y, x + width, y + r);
  ctx.lineTo(x + width, y + height - r);
  ctx.quadraticCurveTo(x + width, y + height, x + width - r, y + height);
  ctx.lineTo(x + r, y + height);
  ctx.quadraticCurveTo(x, y + height, x, y + height - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function hairline(ctx: CanvasRenderingContext2D, x: number, y: number, width: number) {
  ctx.strokeStyle = COLORS.line;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x + width, y);
  ctx.stroke();
}

function drawSpacedText(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, spacing: number) {
  const previousAlign = ctx.textAlign;
  ctx.textAlign = "left";
  let cursor = x;
  for (const char of text) {
    ctx.fillText(char, cursor, y);
    cursor += ctx.measureText(char).width + spacing;
  }
  ctx.textAlign = previousAlign;
}

function drawSpacedTextRight(
  ctx: CanvasRenderingContext2D,
  text: string,
  right: number,
  y: number,
  spacing: number,
) {
  let width = 0;
  for (const char of text) width += ctx.measureText(char).width + spacing;
  drawSpacedText(ctx, text, right - width + spacing, y, spacing);
}

function truncateText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let result = text;
  while (result.length > 1 && ctx.measureText(`${result}…`).width > maxWidth) {
    result = result.slice(0, -1);
  }
  return `${result}…`;
}

function font(weight: number, size: number): string {
  return `${weight} ${size}px ${FONT_STACK}`;
}

function firstChar(value: string): string {
  return Array.from(value.trim())[0]?.toUpperCase() ?? "T";
}

function formatDate(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const month = `${date.getMonth() + 1}`.padStart(2, "0");
  const day = `${date.getDate()}`.padStart(2, "0");
  return `${date.getFullYear()}.${month}.${day}`;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

function safeName(value: string): string {
  return value.replace(/[^\w.-]+/g, "_") || "me";
}

function loadImage(
  src: string,
  options: { cacheBust?: boolean } = {},
): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const image = new Image();
    image.crossOrigin = "anonymous";
    image.onload = () => resolve(image);
    image.onerror = () => resolve(null);
    image.src = options.cacheBust ? cacheBustUrl(src) : src;
  });
}

/**
 * 页面里的头像 <img> 会以 no-cors 方式缓存上传图片，而缓存响应没有
 * Access-Control-Allow-Origin；海报再用同一 URL 以 CORS 方式读取时
 * 会命中这份缓存并失败，导致头像退回首字母。加一次性参数强制重新请求，
 * 拿到带 CORS 头的响应后 Canvas 才能安全导出。
 */
function cacheBustUrl(src: string): string {
  if (!/^https?:/i.test(src)) return src;
  try {
    const url = new URL(src);
    url.searchParams.set("_fp", String(Date.now()));
    return url.toString();
  } catch {
    return src;
  }
}

function canvasToBlob(canvas: HTMLCanvasElement, errorMessage: string): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error(errorMessage));
    }, "image/png");
  });
}
