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
import { getStoredLocale, translate } from "@/i18n/LocaleContext";
import type { Locale, MessageKey } from "@/i18n/LocaleContext";

export interface ModeMeta {
  id: TravelMode;
  labelKey: MessageKey;
  hintKey: MessageKey;
  icon: LucideIcon;
  /** 高德 URI 导航参数 */
  navMode: "car" | "bus" | "walk" | "ride";
}

export const TRAVEL_MODES: ModeMeta[] = [
  { id: "auto", labelKey: "guideRoute.mode.auto.label", hintKey: "guideRoute.mode.auto.hint", icon: Sparkles, navMode: "car" },
  { id: "walking", labelKey: "guideRoute.mode.walking.label", hintKey: "guideRoute.mode.walking.hint", icon: Footprints, navMode: "walk" },
  { id: "cycling", labelKey: "guideRoute.mode.cycling.label", hintKey: "guideRoute.mode.cycling.hint", icon: Bike, navMode: "ride" },
  { id: "motorcycle", labelKey: "guideRoute.mode.motorcycle.label", hintKey: "guideRoute.mode.motorcycle.hint", icon: CircleGauge, navMode: "car" },
  { id: "taxi", labelKey: "guideRoute.mode.taxi.label", hintKey: "guideRoute.mode.taxi.hint", icon: CarTaxiFront, navMode: "car" },
  { id: "car", labelKey: "guideRoute.mode.car.label", hintKey: "guideRoute.mode.car.hint", icon: CarFront, navMode: "car" },
  { id: "bus", labelKey: "guideRoute.mode.bus.label", hintKey: "guideRoute.mode.bus.hint", icon: BusFront, navMode: "bus" },
  { id: "boat", labelKey: "guideRoute.mode.boat.label", hintKey: "guideRoute.mode.boat.hint", icon: Ship, navMode: "car" },
  { id: "flight", labelKey: "guideRoute.mode.flight.label", hintKey: "guideRoute.mode.flight.hint", icon: Plane, navMode: "car" },
  // 兼容旧数据
  { id: "driving", labelKey: "guideRoute.mode.driving.label", hintKey: "guideRoute.mode.driving.hint", icon: CarFront, navMode: "car" },
  { id: "transit", labelKey: "guideRoute.mode.transit.label", hintKey: "guideRoute.mode.transit.hint", icon: TrainFront, navMode: "bus" },
];

const MODE_MAP = new Map<string, ModeMeta>(TRAVEL_MODES.map((mode) => [mode.id, mode]));

export function modeMeta(mode?: string): ModeMeta {
  return (mode && MODE_MAP.get(mode)) || MODE_MAP.get("car")!;
}

export function modeLabel(mode?: string, locale: Locale = getStoredLocale()): string {
  return translate(locale, modeMeta(mode).labelKey);
}

export function modeHint(mode?: string, locale: Locale = getStoredLocale()): string {
  return translate(locale, modeMeta(mode).hintKey);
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
