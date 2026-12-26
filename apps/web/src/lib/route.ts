import {
  Bike,
  BusFront,
  CarFront,
  CarTaxiFront,
  CircleGauge,
  Footprints,
  Plane,
  Ship,
  Sparkles,
  TrainFront,
  type LucideIcon,
} from "lucide-react";
import type { TravelMode, Waypoint } from "@photrail/shared";

export interface ModeMeta {
  id: TravelMode;
  label: string;
  hint: string;
  icon: LucideIcon;
  /** 高德 URI 导航参数 */
  navMode: "car" | "bus" | "walk" | "ride";
}

export const TRAVEL_MODES: ModeMeta[] = [
  { id: "auto", label: "AI 决策", hint: "按地点间距自动选择步行、骑行、打车或自驾", icon: Sparkles, navMode: "car" },
  { id: "walking", label: "步行", hint: "老城与湖畔最自在", icon: Footprints, navMode: "walk" },
  { id: "cycling", label: "骑自行车", hint: "中短距离灵活省力", icon: Bike, navMode: "ride" },
  { id: "motorcycle", label: "摩托车", hint: "避开拥堵，注意限行", icon: CircleGauge, navMode: "car" },
  { id: "taxi", label: "打车", hint: "点对点，最省心", icon: CarTaxiFront, navMode: "car" },
  { id: "car", label: "自己开车", hint: "跨区与郊区更自由", icon: CarFront, navMode: "car" },
  { id: "bus", label: "坐公交车", hint: "地铁 + 公交更省钱", icon: BusFront, navMode: "bus" },
  { id: "boat", label: "坐船", hint: "跨水与海岛线路", icon: Ship, navMode: "car" },
  { id: "flight", label: "坐飞机", hint: "跨城长途最快", icon: Plane, navMode: "car" },
  // 兼容旧数据
  { id: "driving", label: "自驾", hint: "旧路线数据", icon: CarFront, navMode: "car" },
  { id: "transit", label: "公共交通", hint: "旧路线数据", icon: TrainFront, navMode: "bus" },
];

const MODE_MAP = new Map<string, ModeMeta>(TRAVEL_MODES.map((mode) => [mode.id, mode]));

export function modeMeta(mode?: string): ModeMeta {
  return (mode && MODE_MAP.get(mode)) || MODE_MAP.get("car")!;
}

export function modeLabel(mode?: string): string {
  return modeMeta(mode).label;
}

/** POI 数据没有门牌地址，用城市 + 行政区 + 名称拼出可复制、可搜索的地址。 */
export function waypointAddress(point: Waypoint, city?: string): string {
  const address = point.address?.trim();
  if (address && address.length > 2 && address !== point.name) return address;
  if (city && !point.name.includes(city)) return `${city} · ${point.name}`;
  return point.name;
}

function encodedTo(value: string): string {
  return encodeURIComponent(value).replace(/%2C/g, ",");
}

/** 高德手机 App / Web 导航 URI，callnative=1 会优先唤起手机高德。 */
export function amapNavigationUrl(point: Waypoint, mode?: string, city?: string): string {
  const navMode = modeMeta(mode).navMode;
  const params = [
    `to=${encodedTo(`${point.lng},${point.lat},${point.name}`)}`,
    `mode=${navMode}`,
    "policy=1",
    "src=photrail",
    "coordinate=gaode",
    "callnative=1",
  ];
  if (navMode === "bus" && city) params.push(`city=${encodeURIComponent(city)}`);
  return `https://uri.amap.com/navigation?${params.join("&")}`;
}

/** 在高德地图中定位到该坐标（不支持路线导航的方式使用）。 */
export function amapMarkerUrl(point: Waypoint): string {
  return `https://uri.amap.com/marker?position=${point.lng},${point.lat}&name=${encodeURIComponent(
    point.name,
  )}&src=photrail&coordinate=gaode&callnative=1`;
}

export async function copyText(text: string): Promise<void> {
  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return;
    } catch {
      // 无焦点或权限被拒时回退到 execCommand
    }
  }
  const textarea = document.createElement("textarea");
  textarea.value = text;
  textarea.setAttribute("readonly", "");
  textarea.style.position = "fixed";
  textarea.style.opacity = "0";
  document.body.appendChild(textarea);
  textarea.select();
  const copied = document.execCommand("copy");
  document.body.removeChild(textarea);
  if (!copied) throw new Error("copy failed");
}
