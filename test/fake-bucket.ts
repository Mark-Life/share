import type { BucketBody, BucketLike, BucketListOptions, BucketObject } from "../src/api/bucket.ts";

export interface FakeObject {
  readonly key: string;
  readonly body?: string;
  readonly size?: number;
  readonly uploaded?: Date;
  readonly contentType?: string;
}

const DEFAULT_DATE = new Date("2026-11-01T12:00:00Z");

/** In-memory bucket: keys in byte order like R2, real cursors, and counters for every call. */
export const fakeBucket = (seed: readonly FakeObject[], options: { readonly pageWithInclude?: number } = {}) => {
  const store = new Map<string, Required<Omit<FakeObject, "contentType">> & { contentType: string | undefined; etag: string }>();
  let version = 0;
  const put = (o: FakeObject) => {
    const body = o.body ?? "";
    version += 1;
    store.set(o.key, {
      key: o.key,
      body,
      size: o.size ?? new TextEncoder().encode(body).length,
      uploaded: o.uploaded ?? DEFAULT_DATE,
      contentType: o.contentType,
      etag: `etag-${version}`,
    });
  };
  seed.forEach(put);
  const calls = { list: 0, get: 0 };

  const sortedKeys = () => Array.from(store.keys()).sort((a, b) => (Buffer.compare(Buffer.from(a), Buffer.from(b))));

  const bucket: BucketLike = {
    list: async (opts: BucketListOptions) => {
      calls.list += 1;
      const limit = Math.min(opts.limit ?? 1000, opts.include ? (options.pageWithInclude ?? 1000) : 1000);
      const keys = sortedKeys().filter((k) => k.startsWith(opts.prefix ?? ""));
      const start = opts.cursor === undefined ? 0 : Number(opts.cursor);
      const page = keys.slice(start, start + limit);
      const objects: BucketObject[] = page.map((key) => {
        const o = store.get(key)!;
        return {
          key,
          size: o.size,
          etag: o.etag,
          uploaded: o.uploaded,
          ...(opts.include?.includes("httpMetadata") ? { httpMetadata: { contentType: o.contentType } } : {}),
        };
      });
      const next = start + limit;
      return next < keys.length ? { objects, truncated: true, cursor: String(next) } : { objects, truncated: false };
    },
    get: async (key: string): Promise<BucketBody | null> => {
      calls.get += 1;
      const o = store.get(key);
      return o ? { etag: o.etag, text: async () => o.body } : null;
    },
  };
  return { bucket, calls, put, remove: (key: string) => store.delete(key) };
};
