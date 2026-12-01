import { Cache, Clock, Context, Effect, Exit, Layer, Option, Schema } from "effect";
import { CRAWL_PREFIX, META_FILE } from "../../skills/share/scripts/meta.ts";
import { crawlPrefixesFromKeys } from "../robots.ts";
import { Bucket, type BucketObject } from "./bucket.ts";
import type { ShareInfo } from "./schema.ts";

export interface IndexedFile {
  readonly key: string;
  readonly size: number;
  readonly modified: string;
  readonly contentType: string | null;
}

export interface FolderNode {
  /** `""` for the root, else ends with `/`. */
  readonly key: string;
  readonly files: number;
  readonly bytes: number;
  readonly modified: string | null;
  /** Shares at or below this folder, so a folder holding only a broken share still shows. */
  readonly shares: number;
  readonly share: ShareInfo | null;
  readonly hasIndexHtml: boolean;
  readonly folders: ReadonlySet<string>;
  readonly items: readonly IndexedFile[];
}

export interface BucketIndex {
  readonly folders: ReadonlyMap<string, FolderNode>;
  readonly crawl: readonly string[];
  readonly indexedAt: string;
}

type Mutable<T> = { -readonly [K in keyof T]: T[K] };
interface Draft extends Mutable<Omit<FolderNode, "folders" | "items">> {
  readonly folders: Set<string>;
  readonly items: IndexedFile[];
}

/** `a/b/c.txt` -> `a/b/`; `c.txt` -> `""`. Also works for folder keys: `a/b/` -> `a/`. */
export const parentOf = (key: string) => {
  const trimmed = key.endsWith("/") ? key.slice(0, -1) : key;
  const slash = trimmed.lastIndexOf("/");
  return slash === -1 ? "" : trimmed.slice(0, slash + 1);
};

const isMeta = (key: string) => key === META_FILE || key.endsWith(`/${META_FILE}`);

/** Prefixes that hold a `_meta.json`; a root `_meta.json` is not a share. */
export const sharePrefixes = (objects: readonly Pick<BucketObject, "key">[]) =>
  objects
    .filter((o) => o.key.endsWith(`/${META_FILE}`) && !o.key.startsWith(CRAWL_PREFIX))
    .map((o) => o.key.slice(0, -META_FILE.length));

const slugOf = (prefix: string) => prefix.slice(0, -1).split("/").at(-1) ?? prefix;

export const fallbackShare = (prefix: string): ShareInfo => ({
  title: slugOf(prefix),
  entry: "",
  host: "",
  updatedAt: "",
  metaValid: false,
});

const newer = (a: string | null, b: string) => (a === null || b > a ? b : a);

/** Folder tree with rollups, from one full bucket listing. Pure. */
export const buildIndex = ({
  objects,
  shares,
  now,
}: {
  objects: readonly BucketObject[];
  shares: ReadonlyMap<string, ShareInfo>;
  now: Date;
}): BucketIndex => {
  const folders = new Map<string, Draft>();
  const blank = (key: string): Draft => ({
    key,
    files: 0,
    bytes: 0,
    modified: null,
    shares: 0,
    share: null,
    hasIndexHtml: false,
    folders: new Set(),
    items: [],
  });
  const root = blank("");
  folders.set("", root);

  const ensure = (key: string): Draft => {
    const found = folders.get(key);
    if (found) return found;
    const node = blank(key);
    folders.set(key, node);
    ensure(parentOf(key)).folders.add(key);
    return node;
  };
  const ancestors = (key: string) => {
    const chain: Draft[] = [];
    for (let at = key; ; at = parentOf(at)) {
      chain.push(ensure(at));
      if (at === "") return chain;
    }
  };

  for (const object of objects) {
    const { key } = object;
    if (key.startsWith(CRAWL_PREFIX) || isMeta(key)) continue;
    if (key.endsWith("/")) {
      ensure(key);
      continue;
    }
    const parent = parentOf(key);
    const modified = object.uploaded.toISOString();
    const folder = ensure(parent);
    folder.items.push({ key, size: object.size, modified, contentType: object.httpMetadata?.contentType ?? null });
    if (key === `${parent}index.html`) folder.hasIndexHtml = true;
    for (const node of ancestors(parent)) {
      node.files += 1;
      node.bytes += object.size;
      node.modified = newer(node.modified, modified);
    }
  }

  for (const prefix of sharePrefixes(objects)) {
    ensure(prefix).share = shares.get(prefix) ?? fallbackShare(prefix);
    for (const node of ancestors(prefix)) node.shares += 1;
  }

  return {
    folders,
    crawl: crawlPrefixesFromKeys(objects.map((o) => o.key)),
    indexedAt: now.toISOString(),
  };
};

const MetaJson = Schema.fromJsonString(
  Schema.Struct({ title: Schema.String, entry: Schema.String, host: Schema.String, updatedAt: Schema.String })
);
const decodeMeta = Schema.decodeUnknownOption(MetaJson);

/** `ShareInfo` from the text of a `_meta.json`, or the slug fallback when it does not decode. */
export const shareFromMeta = (prefix: string, text: string | null): ShareInfo =>
  Option.match(text === null ? Option.none() : decodeMeta(text), {
    onNone: () => fallbackShare(prefix),
    onSome: (meta) => ({ ...meta, metaValid: true }),
  });

export class BucketError extends Schema.TaggedError<BucketError>()("BucketError", {
  operation: Schema.String,
  cause: Schema.Unknown,
}) {}

const bucketCall = <A>(operation: string, run: () => Promise<A>) =>
  Effect.tryPromise({ try: run, catch: (cause) => new BucketError({ operation, cause }) });

const PAGE_SIZE = 1000;
const META_CONCURRENCY = 16;
const INDEX_TTL = "5 seconds";

const listAll = Effect.fn("Index.listAll")(function* () {
  const bucket = yield* Bucket;
  const objects: BucketObject[] = [];
  let cursor: string | undefined;
  do {
    const after = cursor;
    // with `include`, a page can hold fewer than `limit` keys, so only `truncated` ends the loop
    const page = yield* bucketCall("list", () =>
      bucket.list({ limit: PAGE_SIZE, include: ["httpMetadata"], ...(after === undefined ? {} : { cursor: after }) })
    );
    objects.push(...page.objects);
    cursor = page.truncated ? page.cursor : undefined;
  } while (cursor !== undefined);
  return objects;
});

const metaCacheKey = (object: Pick<BucketObject, "key" | "etag">) => `${object.etag}\n${object.key}`;

export class IndexLoader extends Context.Service<
  IndexLoader,
  { readonly load: Effect.Effect<BucketIndex, BucketError, Bucket> }
>()("share/IndexLoader") {
  /** One index per loader: 5s TTL, concurrent loads share one build, metas cached by key + etag. */
  static readonly layer = Layer.effect(
    IndexLoader,
    Effect.gen(function* () {
      const metas = yield* Cache.make({
        capacity: 10_000,
        requireServicesAt: "lookup",
        lookup: Effect.fn("Index.readMeta")(function* (cacheKey: string) {
          const key = cacheKey.slice(cacheKey.indexOf("\n") + 1);
          const bucket = yield* Bucket;
          const body = yield* bucketCall("get", () => bucket.get(key));
          const text = body === null ? null : yield* bucketCall("text", () => body.text());
          return shareFromMeta(key.slice(0, -META_FILE.length), text);
        }),
      });

      const build = Effect.fn("Index.build")(function* () {
        const objects = yield* listAll();
        const metaObjects = objects.filter((o) => o.key.endsWith(`/${META_FILE}`) && !o.key.startsWith(CRAWL_PREFIX));
        const shares = yield* Effect.forEach(
          metaObjects,
          (o) => Effect.map(Cache.get(metas, metaCacheKey(o)), (share) => [o.key.slice(0, -META_FILE.length), share] as const),
          { concurrency: META_CONCURRENCY }
        );
        const now = yield* Clock.currentTimeMillis;
        return buildIndex({ objects, shares: new Map(shares), now: new Date(now) });
      });

      const index = yield* Cache.makeWith((_: "index") => build(), {
        capacity: 1,
        requireServicesAt: "lookup",
        timeToLive: (exit) => (Exit.isSuccess(exit) ? INDEX_TTL : 0),
      });

      return IndexLoader.of({ load: Cache.get(index, "index") });
    })
  );
}
