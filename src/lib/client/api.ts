"use client";

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public data: Record<string, unknown> | null = null,
  ) {
    super(message);
  }
}

type Init = Omit<RequestInit, "body"> & { json?: unknown; body?: BodyInit | null };

/** fetch with JSON in/out, same-origin cookies, and a redirect to /login when the session is gone. */
export async function api<T>(path: string, init: Init = {}): Promise<T> {
  const headers = new Headers(init.headers);
  let body = init.body;
  if (init.json !== undefined) {
    headers.set("Content-Type", "application/json");
    body = JSON.stringify(init.json);
  }
  const res = await fetch(path, { ...init, headers, body, credentials: "same-origin", cache: "no-store" });
  const data = (await res.json().catch(() => null)) as Record<string, unknown> | null;
  if (res.status === 401 && !path.startsWith("/api/auth/")) {
    window.location.href = "/login";
    throw new ApiError(401, "Signed out");
  }
  if (!res.ok) {
    const message = (data && typeof data.error === "string" && data.error) || res.statusText || "Request failed";
    throw new ApiError(res.status, message, data);
  }
  return data as T;
}

export function errorMessage(err: unknown): string {
  if (err instanceof ApiError) return err.message;
  if (err instanceof Error) return err.message === "Failed to fetch" ? "No connection to the server." : err.message;
  return "Something went wrong.";
}
