import type { Locale } from "@/i18n/LocaleContext";
import {
  COUNTRY_CODES,
  COUNTRY_NAME_FALLBACK,
  COUNTRY_NAMES,
  localizeCountryName,
} from "./countryNames";

/**
 * 国界与国名数据来源：
 * - world-atlas countries-50m.json（Natural Earth 1:50m，公有领域）
 * - world-countries（中文译名与 ISO 代码，ODbL）
 * 数据仅在需要国家统计或绘制海报时按需加载。
 */

export type CountryPoint = [number, number];

export interface CountryPolygon {
  /** 第一个环是外轮廓，其余是孔洞 */
  rings: CountryPoint[][];
  minLng: number;
  maxLng: number;
  minLat: number;
  maxLat: number;
}

export interface CountryShape {
  /** 稳定的唯一键：ISO 数字代码，或没有代码时的英文国名 */
  key: string;
  name: string;
  /** ISO 3166-1 alpha-2；少数地区为空 */
  code: string;
  polygons: CountryPolygon[];
}

interface TopologyGeometry {
  type: "Polygon" | "MultiPolygon";
  arcs: number[][] | number[][][];
  id?: string | number;
  properties?: { name?: string };
}

interface Topology {
  transform?: { scale: [number, number]; translate: [number, number] };
  arcs: number[][][];
  objects: {
    countries: {
      geometries: TopologyGeometry[];
    };
  };
}

let cachedShapes: CountryShape[] | null = null;
let pendingLoad: Promise<CountryShape[]> | null = null;

/**
 * 懒加载 Natural Earth 1:50m 国界数据（约 740 KB）。
 * 50m 精度能正确识别新加坡、马尔代夫等小岛国；页面首次需要
 * 做国家识别或绘制海报时才会下载。
 */
export function loadCountryShapes(): Promise<CountryShape[]> {
  if (cachedShapes) return Promise.resolve(cachedShapes);
  if (!pendingLoad) {
    pendingLoad = import("../assets/countries-50m.json")
      .then((module) => {
        cachedShapes = buildCountryShapes(module.default as unknown as Topology);
        return cachedShapes;
      })
      .catch((error) => {
        pendingLoad = null;
        throw error;
      });
  }
  return pendingLoad;
}

/** 已加载的国界数据；未加载时返回 null（用于同步渲染）。 */
export function getCountryShapes(): CountryShape[] | null {
  return cachedShapes;
}

/** 海岸线在 1:50m 精度下会被简化，允许落到近海的城市坐标吸附到最近国家。 */
const COASTAL_TOLERANCE = 0.2; // 约 20 公里

/**
 * 用射线法判断坐标属于哪个国家/地区。
 * 跨 180° 经线的多边形会尝试 ±360° 平移，避免斐济、俄罗斯东部被漏判；
 * 若坐标恰好落在被简化的海岸线外侧（如纽约、里斯本、香港），
 * 则吸附到 20 公里内最近的陆地。
 */
export function locateCountry(
  shapes: CountryShape[],
  lat: number,
  lng: number,
): CountryShape | null {
  const contained = findContainingCountry(shapes, lat, lng);
  if (contained) return contained;
  return findNearestCountry(shapes, lat, lng);
}

export interface CountryCount {
  name: string;
  count: number;
}

/** 汇总一组坐标落在哪些国家，按到访次数排序（国名按 locale 本地化）。 */
export function summarizeCountries(
  shapes: CountryShape[],
  points: { lat: number; lng: number }[],
  locale: Locale = "zh-CN",
): CountryCount[] {
  const counts = new Map<string, number>();
  for (const point of points) {
    const country = locateCountry(shapes, point.lat, point.lng);
    if (!country) continue;
    const name = localizeCountryName(country.name, locale);
    counts.set(name, (counts.get(name) ?? 0) + 1);
  }
  return Array.from(counts, ([name, count]) => ({ name, count })).sort(
    (a, b) => b.count - a.count || a.name.localeCompare(b.name, locale),
  );
}

function findContainingCountry(
  shapes: CountryShape[],
  lat: number,
  lng: number,
): CountryShape | null {
  for (const shape of shapes) {
    for (const polygon of shape.polygons) {
      if (lat < polygon.minLat || lat > polygon.maxLat) continue;
      for (const shift of [0, 360, -360]) {
        const x = lng + shift;
        if (x < polygon.minLng || x > polygon.maxLng) continue;
        if (!pointInRing(x, lat, polygon.rings[0])) continue;

        let inHole = false;
        for (let i = 1; i < polygon.rings.length; i += 1) {
          if (pointInRing(x, lat, polygon.rings[i])) {
            inHole = true;
            break;
          }
        }
        if (!inHole) return shape;
      }
    }
  }
  return null;
}

function findNearestCountry(
  shapes: CountryShape[],
  lat: number,
  lng: number,
): CountryShape | null {
  let best = COASTAL_TOLERANCE * COASTAL_TOLERANCE;
  let bestShape: CountryShape | null = null;
  const cosLat = Math.cos((lat * Math.PI) / 180);

  for (const shape of shapes) {
    for (const polygon of shape.polygons) {
      if (lat < polygon.minLat - COASTAL_TOLERANCE || lat > polygon.maxLat + COASTAL_TOLERANCE) {
        continue;
      }
      for (const shift of [0, 360, -360]) {
        const x = lng + shift;
        if (
          x < polygon.minLng - COASTAL_TOLERANCE ||
          x > polygon.maxLng + COASTAL_TOLERANCE
        ) {
          continue;
        }
        for (const ring of polygon.rings) {
          for (let i = 1; i < ring.length; i += 1) {
            const distance = segmentDistanceSquared(
              x,
              lat,
              ring[i - 1][0],
              ring[i - 1][1],
              ring[i][0],
              ring[i][1],
              cosLat,
            );
            if (distance < best) {
              best = distance;
              bestShape = shape;
            }
          }
        }
      }
    }
  }

  return bestShape;
}

function segmentDistanceSquared(
  x: number,
  y: number,
  ax: number,
  ay: number,
  bx: number,
  by: number,
  cosLat: number,
): number {
  const dx = (bx - ax) * cosLat;
  const dy = by - ay;
  const px = (x - ax) * cosLat;
  const py = y - ay;
  const length = dx * dx + dy * dy;
  const t = length > 0 ? Math.max(0, Math.min(1, (px * dx + py * dy) / length)) : 0;
  const offsetX = px - t * dx;
  const offsetY = py - t * dy;
  return offsetX * offsetX + offsetY * offsetY;
}

function pointInRing(x: number, y: number, ring: CountryPoint[]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i, i += 1) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) {
      inside = !inside;
    }
  }
  return inside;
}

function buildCountryShapes(topology: Topology): CountryShape[] {
  const arcs = decodeArcs(topology);
  const shapes: CountryShape[] = [];

  for (const geometry of topology.objects.countries.geometries) {
    const rawPolygons = geometry.type === "Polygon" ? [geometry.arcs] : geometry.arcs;
    const polygons: CountryPolygon[] = [];

    for (const rawPolygon of rawPolygons as number[][][]) {
      const rings = rawPolygon.map((arcIndexes) => unwrapRing(ringFromArcs(arcIndexes, arcs)));
      if (rings.length === 0 || rings[0].length < 3) continue;

      const bounds = ringBounds(rings[0]);
      polygons.push({ rings, ...bounds });
    }

    if (polygons.length === 0) continue;

    const rawId = geometry.id === undefined ? "" : String(geometry.id);
    const fallbackName = geometry.properties?.name ?? "";
    const name =
      (rawId ? COUNTRY_NAMES[rawId] : undefined) ??
      COUNTRY_NAME_FALLBACK[fallbackName] ??
      fallbackName ??
      "未知地区";
    const code = rawId ? COUNTRY_CODES[rawId] ?? "" : "";

    shapes.push({
      key: rawId || fallbackName || name,
      name,
      code,
      polygons,
    });
  }

  return shapes;
}

function decodeArcs(topology: Topology): CountryPoint[][] {
  const scale = topology.transform?.scale ?? [1, 1];
  const translate = topology.transform?.translate ?? [0, 0];
  return topology.arcs.map((arc) => {
    let x = 0;
    let y = 0;
    return arc.map(([dx, dy]) => {
      x += dx;
      y += dy;
      return [x * scale[0] + translate[0], y * scale[1] + translate[1]] as CountryPoint;
    });
  });
}

function ringFromArcs(arcIndexes: number[], arcs: CountryPoint[][]): CountryPoint[] {
  const points: CountryPoint[] = [];
  for (const index of arcIndexes) {
    const arc = index < 0 ? [...arcs[~index]].reverse() : arcs[index];
    for (let i = points.length === 0 ? 0 : 1; i < arc.length; i += 1) {
      points.push(arc[i]);
    }
  }

  // TopoJSON 的环首尾通常已经重合；没有重合时补上，保证填充闭合。
  const first = points[0];
  const last = points[points.length - 1];
  if (first && last && (first[0] !== last[0] || first[1] !== last[1])) {
    points.push(first);
  }
  return points;
}

/** 把跨日界线的环解缠，让相邻点的经度差不超过 180°。 */
function unwrapRing(points: CountryPoint[]): CountryPoint[] {
  if (points.length === 0) return points;
  const unwrapped: CountryPoint[] = [points[0]];
  let previousLng = points[0][0];

  for (let i = 1; i < points.length; i += 1) {
    let lng = points[i][0];
    while (lng - previousLng > 180) lng -= 360;
    while (lng - previousLng < -180) lng += 360;
    unwrapped.push([lng, points[i][1]]);
    previousLng = lng;
  }
  return unwrapped;
}

function ringBounds(ring: CountryPoint[]) {
  let minLng = Infinity;
  let maxLng = -Infinity;
  let minLat = Infinity;
  let maxLat = -Infinity;
  for (const [lng, lat] of ring) {
    if (lng < minLng) minLng = lng;
    if (lng > maxLng) maxLng = lng;
    if (lat < minLat) minLat = lat;
    if (lat > maxLat) maxLat = lat;
  }
  return { minLng, maxLng, minLat, maxLat };
}

