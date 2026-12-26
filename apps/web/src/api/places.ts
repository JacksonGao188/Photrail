import type { CitySummary, POI, Post, RegionCountry } from "@photrail/shared";
import { qs, request } from "@/api/client";

export function fetchCities() {
  return request<{ items: CitySummary[] }>("/cities");
}

/** 国家 → 省/州 → 城市 三级树，供级联选择器使用。 */
export function fetchRegions() {
  return request<{ items: RegionCountry[] }>("/regions");
}

export function fetchPOIs(
  params: {
    country?: string;
    province?: string;
    city?: string;
    category?: string;
    q?: string;
    limit?: number;
  } = {},
) {
  return request<{ items: POI[] }>(`/pois${qs(params)}`);
}

export function fetchPOI(id: string) {
  return request<{ poi: POI }>(`/pois/${id}`);
}

export function searchAll(q: string) {
  return request<{ posts: Post[]; pois: POI[] }>(`/search${qs({ q })}`);
}
