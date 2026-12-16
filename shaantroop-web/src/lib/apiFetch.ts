/**
 * Authenticated fetch utility for the Shaant Roop storefront and admin dashboard.
 *
 * Strategy:
 * 1. Sends HttpOnly cookies cross-origin via `credentials: "include"`.
 * 2. Also attaches `Authorization: Bearer <token>` from localStorage when present
 *    (covers cross-domain Vercel <-> Render requests if third-party cookies are blocked).
 */

const IS_SERVER = typeof window === "undefined";

export const API_BASE_URL = IS_SERVER
  ? (process.env.INTERNAL_API_URL ||
    process.env.NEXT_PUBLIC_API_URL ||
    process.env.NEXT_PUBLIC_API_BASE_URL ||
    "http://localhost:8085")
  : (process.env.NEXT_PUBLIC_API_URL ||
    process.env.NEXT_PUBLIC_API_BASE_URL ||
    "http://localhost:8085");

function getTokenFromLocalStorage(): string | null {
  if (typeof window === "undefined") return null;
  return localStorage.getItem("shaantroop_token");
}

function buildHeaders(isFormData: boolean, extraHeaders?: HeadersInit): Headers {
  const headers = new Headers(extraHeaders);

  if (!isFormData && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  const token = getTokenFromLocalStorage();
  if (token && !headers.has("Authorization")) {
    headers.set("Authorization", `Bearer ${token}`);
  }

  return headers;
}

export async function apiFetch<T = unknown>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const { headers: extraHeaders, ...restOptions } = options;
  const isFormData =
    typeof FormData !== "undefined" && restOptions.body instanceof FormData;

  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...restOptions,
    headers: buildHeaders(isFormData, extraHeaders),
    credentials: "include",
  });

  if (!response.ok) {
    const rawText = await response.text().catch(() => "");
    let message = `Request failed with status ${response.status}`;

    if (rawText) {
      try {
        const errorBody = JSON.parse(rawText) as {
          message?: string;
          error?: string;
        };
        message = errorBody.message || errorBody.error || message;
      } catch {
        message = rawText;
      }
    }

    throw new Error(message);
  }

  if (response.status === 204) return undefined as T;

  const contentType = response.headers.get("content-type") ?? "";
  if (!contentType.includes("application/json")) {
    return (await response.text()) as unknown as T;
  }

  return response.json() as Promise<T>;
}

// ── Convenience methods ───────────────────────────────────────────────────────

export const api = {
  get: <T>(path: string) => apiFetch<T>(path, { method: "GET" }),

  post: <T>(path: string, body: unknown) =>
    apiFetch<T>(path, { method: "POST", body: JSON.stringify(body) }),

  put: <T>(path: string, body: unknown) =>
    apiFetch<T>(path, { method: "PUT", body: JSON.stringify(body) }),

  delete: <T>(path: string) => apiFetch<T>(path, { method: "DELETE" }),
};