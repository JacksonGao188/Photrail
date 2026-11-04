import type { CitySummary, POI, Post } from "@trailog/shared";
import { qs, request } from "@/api/client";

export function fetchCities() {
  return request<{ items: CitySummary[] }>("/cities");
}

export function fetchPOIs(
  params: { city?: string; category?: string; q?: string; limit?: number } = {},
) {
  return request<{ items: POI[] }>(`/pois${qs(params)}`);
}

export function fetchPOI(id: string) {
  return request<{ poi: POI }>(`/pois/${id}`);
}

export function searchAll(q: string) {
  return request<{ posts: Post[]; pois: POI[] }>(`/search${qs({ q })}`);
}
