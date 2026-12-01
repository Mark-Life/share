/** Written by the CLI as `<prefix>/_meta.json`; marks a prefix as one share. */
export interface ShareMeta {
  title: string;
  /** File the share URL opens: `index.html` for sites, the file itself otherwise. */
  entry: string;
  source: string;
  host: string;
  createdAt: string;
  updatedAt: string;
  /** Open to crawlers: listed as `Allow` in robots.txt, served without `noindex`. */
  crawlable?: boolean;
}

export const META_FILE = "_meta.json";

/**
 * `_crawl/<ns>/<slug>` (no trailing slash) is an empty marker for each crawlable share. The Worker
 * lists these to build robots.txt, so it never reads every `_meta.json`.
 */
export const CRAWL_PREFIX = "_crawl/";

export const ROBOTS_VALUES = ["allow", "deny"] as const;

/** First path segment of the admin page. Cloudflare Access guards it, so no share may use it. */
export const ADMIN_PATH = "admin";

/** Namespace that the bucket lifecycle rule empties after `JUNK_DAYS`. */
export const JUNK_NS = "junk";
export const JUNK_DAYS = 30;

/** Percent-encodes each `/`-separated segment of a key, keeping the slashes. */
export const encodeSegments = (path: string) => path.split("/").map(encodeURIComponent).join("/");

/** URL path of a share: `/<prefix>` for sites (`index.html`), `/<prefix><entry>` otherwise. Each segment is encoded. */
export const publicPath = (prefix: string, entry: string) =>
  `/${encodeSegments(prefix)}${entry === "index.html" ? "" : encodeSegments(entry)}`;
