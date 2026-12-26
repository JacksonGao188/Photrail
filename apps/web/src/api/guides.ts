import type { Guide, GuideRequest, Post } from "@photrail/shared";
import { qs, request } from "@/api/client";

export function generateGuide(payload: GuideRequest) {
  return request<{ guide: Guide; cached: boolean }>("/ai/guide", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function saveGuide(payload: {
  title: string;
  city: string;
  days: number;
  budget: number;
  interests: string[];
  content: Guide["content"];
  generatedBy: string;
  visibility?: "public" | "private";
}) {
  return request<{ guide: Guide; post: Post }>("/guides", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function fetchGuides(params: { username?: string; city?: string; limit?: number } = {}) {
  return request<{ items: Guide[] }>(`/guides${qs(params)}`);
}

export function fetchGuide(id: string) {
  return request<{ guide: Guide }>(`/guides/${id}`);
}
