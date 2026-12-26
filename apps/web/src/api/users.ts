import type { FootprintsResponse, Gender, Me, PublicUser, UserCounts } from "@photrail/shared";
import { request } from "@/api/client";

export interface ProfilePatch {
  displayName?: string;
  bio?: string;
  /** 性别：male 男 / female 女 / 空串清除 */
  gender?: Gender;
  homeCity?: string;
  avatarUrl?: string;
  watermarkTemplate?: string;
  watermarkEnabled?: boolean;
  followListsPublic?: boolean;
  footprintsPublic?: boolean;
}

export function updateProfile(patch: ProfilePatch) {
  return request<{ user: Me }>("/users/me", { method: "PATCH", body: JSON.stringify(patch) });
}

export function fetchUser(username: string) {
  return request<{ user: PublicUser }>(`/users/${encodeURIComponent(username)}`);
}

export function toggleFollow(username: string) {
  return request<{ following: boolean; counts: UserCounts }>(
    `/users/${encodeURIComponent(username)}/follow`,
    { method: "POST" },
  );
}

export function fetchFollowers(username: string) {
  return request<{ items: PublicUser[] }>(`/users/${encodeURIComponent(username)}/followers`);
}

export function fetchFollowing(username: string) {
  return request<{ items: PublicUser[] }>(`/users/${encodeURIComponent(username)}/following`);
}

export function fetchFootprints(username: string) {
  return request<FootprintsResponse>(`/users/${encodeURIComponent(username)}/footprints`);
}

export function fetchMyStats() {
  return request<{ counts: UserCounts; cities: string[] }>("/me/stats");
}
