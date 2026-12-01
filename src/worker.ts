import { CRAWL_PREFIX, META_FILE } from "../skills/share/scripts/meta.ts";
import { accessUser } from "./access.ts";
import type { BucketLike } from "./api/bucket.ts";
import { adminGate, isAdminPath } from "./api/gate.ts";
import { WORKER_FILES } from "./api/paths.ts";
import { crawlablePrefixes } from "./crawl.ts";
import { isCrawlable } from "./robots.ts";
import { FAVICON_SVG, LANDING_HTML } from "./landing.ts";

export interface Env {
  BUCKET: R2Bucket;
  /** The built admin app (`dist/admin`); the Worker runs first on `/admin*` and serves it after the Access check. */
  ASSETS: Fetcher;
  /** Audience tag of the Access application that guards the admin page. */
  ACCESS_AUD: string;
  /** Zero Trust team domain, e.g. `acme.cloudflareaccess.com`. */
  ACCESS_TEAM_DOMAIN: string;
}

const HTML_CACHE = "no-cache";
const ASSET_CACHE = "public, max-age=3600";
const ROBOTS_CACHE = "public, max-age=300";
/** Everything is closed except crawlable shares; the longer `Allow` wins over `Disallow: /`. */
const robotsTxt = (prefixes: string[]) =>
  ["User-agent: *", ...prefixes.toSorted().map((p) => `Allow: /${p}`), "Disallow: /", ""].join("\n");

const isHtml = (key: string) => /\.html?$/i.test(key);

const contentRange = (header: string, size: number) => {
  const match = /^bytes=(\d*)-(\d*)$/.exec(header.trim());
  if (!match || (match[1] === "" && match[2] === "")) return undefined;
  const [, first, last] = match;
  const start = first === "" ? Math.max(size - Number(last), 0) : Number(first);
  const end = first === "" || last === "" ? size - 1 : Math.min(Number(last), size - 1);
  return `bytes ${start}-${end}/${size}`;
};

const page = (body: string, contentType: string) =>
  new Response(body, { headers: { "content-type": contentType, "cache-control": "public, max-age=3600" } });

const notFound = () => new Response("Not found", { status: 404 });

const serveObject = async ({ request, env, url }: { request: Request; env: Env; url: URL }) => {
  const key = decodeURIComponent(url.pathname.slice(1));
  if (key === "" || key.startsWith(CRAWL_PREFIX) || key.split("/").pop() === META_FILE) return notFound();

  const target = key.endsWith("/") ? `${key}index.html` : key;
  const obj = await env.BUCKET.get(target, { range: request.headers, onlyIf: request.headers });

  if (!obj) {
    // `/demo` → `/demo/` so relative links in the page resolve inside the share
    const isDir = !key.endsWith("/") && (await env.BUCKET.head(`${key}/index.html`));
    return isDir ? Response.redirect(`${url.origin}${url.pathname}/${url.search}`, 301) : notFound();
  }

  const headers = new Headers();
  obj.writeHttpMetadata(headers);
  headers.set("etag", obj.httpEtag);
  headers.set("cache-control", isHtml(target) ? HTML_CACHE : ASSET_CACHE);
  headers.set("accept-ranges", "bytes");
  const prefixes = await crawlablePrefixes(env.BUCKET);
  if (!isCrawlable(prefixes, target)) headers.set("x-robots-tag", "noindex");

  if (!("body" in obj)) return new Response(null, { status: 304, headers });

  const range = obj.range && contentRange(request.headers.get("range") ?? "", obj.size);
  if (range) headers.set("content-range", range);

  return new Response(request.method === "HEAD" ? null : obj.body, {
    status: range ? 206 : 200,
    headers,
  });
};

const admin = (env: Env) =>
  adminGate({
    verify: (request) => accessUser({ request, env }),
    // loaded on demand so public file serving never pays for Effect's module setup
    api: async (request, email) => {
      const { api } = await import("./api/handler.ts");
      return api.fetch({ request, bucket: env.BUCKET satisfies BucketLike, email });
    },
    assets: (request) => env.ASSETS.fetch(request),
  });

export default {
  fetch: async (request, env) => {
    const url = new URL(request.url);
    if (request.method !== "GET" && request.method !== "HEAD") {
      return new Response("Method not allowed", { status: 405 });
    }
    if (url.pathname === `/${WORKER_FILES.robots}`) {
      const body = robotsTxt(await crawlablePrefixes(env.BUCKET));
      return new Response(body, { headers: { "content-type": "text/plain", "cache-control": ROBOTS_CACHE } });
    }
    if (url.pathname === "/") return page(LANDING_HTML, "text/html; charset=utf-8");
    if (url.pathname === `/${WORKER_FILES.favicon}`) return page(FAVICON_SVG, "image/svg+xml");
    if (isAdminPath(url.pathname)) return admin(env)(request);
    return serveObject({ request, env, url });
  },
} satisfies ExportedHandler<Env>;
