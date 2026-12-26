import type { Post, RoutePlan, RouteRequest } from "@photrail/shared";
import { qs, request } from "@/api/client";

export function planRoute(payload: RouteRequest) {
  return request<{ route: RoutePlan }>("/ai/route", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function saveRoute(payload: RoutePlan & { visibility?: "public" | "private" }) {
  return request<{ route: RoutePlan; post: Post }>("/routes", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function fetchRoutes(params: { username?: string; limit?: number } = {}) {
  return request<{ items: RoutePlan[] }>(`/routes${qs(params)}`);
}

export function fetchRoute(id: string) {
  return request<{ route: RoutePlan }>(`/routes/${id}`);
}
