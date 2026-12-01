import { CRAWL_PREFIX } from "../skills/share/scripts/meta.ts";
import { crawlPrefixesFromKeys } from "./robots.ts";

export { isCrawlable } from "./robots.ts";

/** How long one isolate trusts its list of crawlable shares. */
const CRAWL_TTL_MS = 60_000;

let crawlCache: { at: number; prefixes: string[] } | undefined;

/** Namespaces and shares opened to crawlers, from their `_crawl/` markers. */
export const crawlablePrefixes = async (bucket: R2Bucket) => {
  if (crawlCache && Date.now() - crawlCache.at < CRAWL_TTL_MS) return crawlCache.prefixes;
  const keys: string[] = [];
  let cursor: string | undefined;
  do {
    const page = await bucket.list({ prefix: CRAWL_PREFIX, cursor, limit: 1000 });
    keys.push(...page.objects.map((o) => o.key));
    cursor = page.truncated ? page.cursor : undefined;
  } while (cursor);
  const prefixes = crawlPrefixesFromKeys(keys);
  crawlCache = { at: Date.now(), prefixes };
  return prefixes;
};
