import type { Gender, Me } from "@photrail/shared";
import { request } from "@/api/client";

export interface AuthResult {
  token: string;
  user: Me;
}

export function login(payload: { email: string; password: string }) {
  return request<AuthResult>("/auth/login", { method: "POST", body: JSON.stringify(payload) });
}

export function register(payload: {
  email: string;
  username: string;
  password: string;
  displayName?: string;
  gender?: Gender;
}) {
  return request<AuthResult>("/auth/register", { method: "POST", body: JSON.stringify(payload) });
}

export function fetchMe() {
  return request<{ user: Me }>("/auth/me");
}
