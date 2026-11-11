import { CRAWL_PREFIX } from "../skills/share/scripts/meta.ts";

/** How long one isolate trusts its list of crawlable shares. */
const CRAWL_TTL_MS = 60_000;

let crawlCache: { at: number; prefixes: string[] } | undefined;

/** Namespaces and shares opened to crawlers, from their `_crawl/` markers. */
export const crawlablePrefixes = async (bucket: R2Bucket) => {
  if (crawlCache && Date.now() - crawlCache.at < CRAWL_TTL_MS) return crawlCache.prefixes;
  const prefixes: string[] = [];
  let cursor: string | undefined;
  do {
    const page = await bucket.list({ prefix: CRAWL_PREFIX, cursor, limit: 1000 });
    // markers are stored without the trailing slash; adding it back keeps `og` from matching `og-other`
    prefixes.push(...page.objects.map((o) => `${o.key.slice(CRAWL_PREFIX.length).replace(/\/+$/, "")}/`));
    cursor = page.truncated ? page.cursor : undefined;
  } while (cursor);
  crawlCache = { at: Date.now(), prefixes };
  return prefixes;
};

/** True when `key` sits under an open namespace or share. */
export const isCrawlable = (prefixes: string[], key: string) => prefixes.some((p) => key.startsWith(p));
