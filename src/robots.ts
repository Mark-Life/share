import { CRAWL_PREFIX } from "../skills/share/scripts/meta.ts";

/**
 * Namespaces and shares opened to crawlers, from their `_crawl/` marker keys. Markers are stored
 * without the trailing slash; adding it back keeps `og` from matching `og-other`.
 */
export const crawlPrefixesFromKeys = (keys: Iterable<string>) =>
  Array.from(keys)
    .filter((key) => key.startsWith(CRAWL_PREFIX))
    .map((key) => `${key.slice(CRAWL_PREFIX.length).replace(/\/+$/, "")}/`);

/** True when `key` sits under an open namespace or share. */
export const isCrawlable = (prefixes: readonly string[], key: string) => prefixes.some((p) => key.startsWith(p));
