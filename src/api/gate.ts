import { ADMIN_PATH } from "../../skills/share/scripts/meta.ts";
import { API_PREFIX } from "./paths.ts";

const ADMIN_ROOT = `/${ADMIN_PATH}`;

/** True for `/admin` and everything below it, never for `/admin-like` paths. */
export const isAdminPath = (pathname: string) => pathname === ADMIN_ROOT || pathname.startsWith(`${ADMIN_ROOT}/`);

const isApiPath = (pathname: string) => pathname === API_PREFIX || pathname.startsWith(`${API_PREFIX}/`);

export const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
  "media-src 'self'",
  "frame-src 'self'",
  "frame-ancestors 'none'",
  "base-uri 'none'",
].join("; ");

const withHeaders = (response: Response, extra: Record<string, string>) => {
  const headers = new Headers(response.headers);
  for (const [name, value] of Object.entries(extra)) headers.set(name, value);
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
};

const ADMIN_HEADERS = {
  "x-robots-tag": "noindex",
  "referrer-policy": "no-referrer",
  "content-security-policy": CONTENT_SECURITY_POLICY,
};

export interface AdminGate {
  /** Email of the Access user, or undefined when the token is missing or invalid. */
  readonly verify: (request: Request) => Promise<string | undefined>;
  readonly api: (request: Request, email: string) => Promise<Response>;
  readonly assets: (request: Request) => Promise<Response>;
}

/**
 * Every `/admin` path: 403 without a valid Access token, then the JSON API or the static app.
 * An asset miss stays a 404, so admin paths never reach public file serving.
 */
export const adminGate =
  ({ verify, api, assets }: AdminGate) =>
  async (request: Request) => {
    const email = await verify(request);
    if (email === undefined) return withHeaders(new Response("Forbidden", { status: 403 }), ADMIN_HEADERS);
    const { pathname } = new URL(request.url);
    if (isApiPath(pathname)) {
      const response = await api(request, email);
      return withHeaders(response, { ...ADMIN_HEADERS, "cache-control": "no-store" });
    }
    const response = await assets(request);
    return withHeaders(response.status === 404 ? new Response("Not found", { status: 404 }) : response, ADMIN_HEADERS);
  };
