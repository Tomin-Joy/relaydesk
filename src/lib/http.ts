import { z } from "zod";
import { agentAuthorized } from "@/lib/auth/agent";
import { sessionFromRequest, sessionTokenFromRequest, type Session } from "@/lib/auth/session";
import { configuredPublicUrl } from "@/lib/env";

export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
    public extra: Record<string, unknown> = {},
  ) {
    super(message);
  }
}

export function jsonResponse(data: unknown, init: ResponseInit = {}): Response {
  const headers = new Headers(init.headers);
  headers.set("Content-Type", "application/json; charset=utf-8");
  headers.set("Cache-Control", "no-store");
  return new Response(JSON.stringify(data), { ...init, headers });
}

export function errorResponse(err: unknown): Response {
  if (err instanceof HttpError) {
    return jsonResponse({ error: err.message, ...err.extra }, { status: err.status });
  }
  if (err instanceof z.ZodError) {
    const first = err.issues[0];
    const where = first?.path.length ? ` (${first.path.join(".")})` : "";
    return jsonResponse({ error: `${first?.message ?? "Invalid input"}${where}` }, { status: 400 });
  }
  console.error("[relaydesk] unhandled error:", err);
  return jsonResponse({ error: "Something went wrong on the server." }, { status: 500 });
}

/** Parses a JSON body against a zod schema; invalid JSON and schema failures become 400s. */
export async function readJson<S extends z.ZodType>(req: Request, schema: S): Promise<z.infer<S>> {
  let raw: unknown;
  try {
    const text = await req.text();
    raw = text.trim() ? JSON.parse(text) : {};
  } catch {
    throw new HttpError(400, "The request body is not valid JSON.");
  }
  return schema.parse(raw);
}

export function requestHost(req: Request): string {
  return (req.headers.get("x-forwarded-host") || req.headers.get("host") || new URL(req.url).host).split(",")[0].trim();
}

export function isSecureRequest(req: Request): boolean {
  const proto = req.headers.get("x-forwarded-proto");
  if (proto) return proto.split(",")[0].trim() === "https";
  return new URL(req.url).protocol === "https:";
}

/** Where this deployment is reachable: RELAYDESK_PUBLIC_URL, else derived from the request. */
export function requestBaseUrl(req: Request): string {
  return configuredPublicUrl() || `${isSecureRequest(req) ? "https" : "http"}://${requestHost(req)}`;
}

/** Base URL for links sent to the phone: the Settings value wins, then the environment, then the request. */
export async function publicBaseUrl(req: Request): Promise<string> {
  const { getSetting } = await import("@/lib/core/settings");
  const fromSettings = (await getSetting("public_url"))?.trim();
  return fromSettings ? fromSettings.replace(/\/+$/, "") : requestBaseUrl(req);
}

export function isLocalhostRequest(req: Request): boolean {
  const host = requestHost(req).replace(/:\d+$/, "").replace(/^\[|\]$/g, "");
  return host === "localhost" || host === "127.0.0.1" || host === "::1";
}

/**
 * Cross-site request forgery guard for cookie-authenticated writes: a browser always sends Origin on
 * cross-site POSTs, so a mismatch with our host is rejected. Requests without Origin (curl) pass; they
 * cannot carry the victim's cookie anyway.
 */
export function checkOrigin(req: Request): void {
  const origin = req.headers.get("origin");
  if (!origin || origin === "null") return;
  let originHost: string;
  try {
    originHost = new URL(origin).host;
  } catch {
    throw new HttpError(403, "Bad origin.");
  }
  if (originHost !== requestHost(req)) throw new HttpError(403, "Cross-site request blocked.");
}

export function intParam(value: string | string[] | undefined, name = "id"): number {
  const n = Number.parseInt(Array.isArray(value) ? value[0] : (value ?? ""), 10);
  if (!Number.isInteger(n) || n <= 0) throw new HttpError(400, `Invalid ${name}.`);
  return n;
}

export function intQuery(url: URL, name: string, fallback: number, min: number, max: number): number {
  const raw = url.searchParams.get(name);
  if (raw === null || raw === "") return fallback;
  const n = Number.parseInt(raw, 10);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(Math.max(n, min), max);
}

export function boolQuery(url: URL, name: string, fallback = false): boolean {
  const raw = url.searchParams.get(name);
  if (raw === null) return fallback;
  return raw === "1" || raw.toLowerCase() === "true" || raw === "";
}

type Params = Record<string, string | string[] | undefined>;
type RouteContext<P extends Params> = { params: Promise<P> };

export interface UserContext<P extends Params> {
  params: P;
  session: Session;
  token: string;
}

/** Wraps a route handler that needs the signed-in user (cookie session). Writes also pass the origin check. */
export function userRoute<P extends Params = Params>(
  fn: (req: Request, ctx: UserContext<P>) => Promise<Response>,
): (req: Request, ctx: RouteContext<P>) => Promise<Response> {
  return async (req, ctx) => {
    try {
      const session = await sessionFromRequest(req);
      if (!session) throw new HttpError(401, "Not signed in.");
      if (req.method !== "GET" && req.method !== "HEAD") checkOrigin(req);
      const params = ctx?.params ? await ctx.params : ({} as P);
      return await fn(req, { params, session, token: sessionTokenFromRequest(req) as string });
    } catch (err) {
      return errorResponse(err);
    }
  };
}

/** Wraps a route handler for Claude (bearer token). */
export function agentRoute<P extends Params = Params>(
  fn: (req: Request, ctx: { params: P }) => Promise<Response>,
): (req: Request, ctx: RouteContext<P>) => Promise<Response> {
  return async (req, ctx) => {
    try {
      if (!(await agentAuthorized(req))) {
        return jsonResponse(
          { error: "Agent token missing or wrong." },
          { status: 401, headers: { "WWW-Authenticate": 'Bearer realm="relaydesk"' } },
        );
      }
      const params = ctx?.params ? await ctx.params : ({} as P);
      return await fn(req, { params });
    } catch (err) {
      return errorResponse(err);
    }
  };
}

/** Wraps a public route (login, setup): only the error handling. */
export function publicRoute<P extends Params = Params>(
  fn: (req: Request, ctx: { params: P }) => Promise<Response>,
): (req: Request, ctx: RouteContext<P>) => Promise<Response> {
  return async (req, ctx) => {
    try {
      const params = ctx?.params ? await ctx.params : ({} as P);
      return await fn(req, { params });
    } catch (err) {
      return errorResponse(err);
    }
  };
}

export const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));
