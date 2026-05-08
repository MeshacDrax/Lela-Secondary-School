import type { AuthUser } from "@lela/shared";

const API_BASE = (import.meta.env.VITE_API_BASE_URL ?? "").replace(/\/$/, "");

export interface LoginResponse {
  user: AuthUser;
  token: string;
}

export async function apiRequest<T>(path: string, token?: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...init.headers
    }
  });

  if (!response.ok) {
    const payload = await response.json().catch(() => null);
    throw new Error(payload?.error?.message ?? `Request failed with status ${response.status}`);
  }

  const envelope = await response.json();
  return envelope.data as T;
}

export async function login(email: string, password: string) {
  return apiRequest<LoginResponse>("/api/auth/login", undefined, {
    method: "POST",
    body: JSON.stringify({ email, password })
  });
}

export async function downloadReport(moduleKey: string, token: string, format: "pdf" | "excel", query = "") {
  const response = await fetch(`${API_BASE}/api/reports/${moduleKey}?format=${format}&q=${encodeURIComponent(query)}`, {
    headers: {
      Authorization: `Bearer ${token}`
    }
  });

  if (!response.ok) {
    throw new Error("Report export failed");
  }

  const blob = await response.blob();
  const extension = format === "pdf" ? "pdf" : "csv";
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = `${moduleKey}-report.${extension}`;
  anchor.click();
  URL.revokeObjectURL(url);
}

export function realtimeUrl(token: string) {
  return `${API_BASE}/api/realtime?token=${encodeURIComponent(token)}`;
}
