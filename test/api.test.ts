import { afterEach, describe, expect, test } from "bun:test";
import { Schema } from "effect";
import { makeApi } from "../src/api/handler.ts";
import { Listing } from "../src/api/schema.ts";
import { fakeBucket } from "./fake-bucket.ts";
import { BIG_COUNT, BIG_FOLDER, bigFolder, fixture, smallFixture } from "./fixture.ts";

const decodeListing = Schema.decodeUnknownSync(Listing);
const apis: ReturnType<typeof makeApi>[] = [];
afterEach(async () => {
  await Promise.all(apis.splice(0).map((api) => api.dispose()));
});

const setup = (seed = smallFixture(), options?: Parameters<typeof fakeBucket>[1]) => {
  const fake = fakeBucket(seed, options);
  const api = makeApi();
  apis.push(api);
  const get = (path: string) =>
    api.fetch({ request: new Request(`https://share.example${path}`), bucket: fake.bucket, email: "me@example.com" });
  const listPrefix = (prefix: string) => get(`/admin/api/list?prefix=${encodeURIComponent(prefix)}`);
  return { ...fake, get, listPrefix };
};

describe("GET /admin/api/list", () => {
  test("200 with the Listing shape", async () => {
    const { listPrefix } = setup();
    const response = await listPrefix("demos/");
    expect(response.status).toBe(200);
    const listing = decodeListing(await response.json());
    expect(listing.prefix).toBe("demos/");
    expect(listing.folder?.name).toBe("demos");
    expect(listing.entries.map((e) => e.name).sort()).toEqual(["broken-0000", "clip-a1b2", "landing-k3f9", "only-meta-1111"]);
  });
  test("400 for a prefix without a trailing slash", async () => {
    const response = await setup().listPrefix("demos");
    expect(response.status).toBe(400);
  });
  test("400 without a prefix", async () => {
    expect((await setup().get("/admin/api/list")).status).toBe(400);
  });
  test("404 for a missing folder", async () => {
    expect((await setup().listPrefix("nope/")).status).toBe(404);
  });
  test("odd prefixes round-trip through the query string", async () => {
    const response = await setup().listPrefix("odd/");
    const listing = decodeListing(await response.json());
    expect(listing.entries.some((e) => e.key === "odd/a#b.txt")).toBe(true);
  });
});

describe("R2 operations", () => {
  test("cold build lists every page and reads each meta once; warm calls reuse the index", async () => {
    const seed = fixture();
    const { calls, listPrefix } = setup(seed);
    await listPrefix("");
    const pages = Math.ceil(seed.length / 1000);
    const metas = seed.filter((o) => o.key.endsWith("/_meta.json")).length;
    expect(calls).toEqual({ list: pages, get: metas });
    await listPrefix("demos/");
    await listPrefix("ns-1/");
    expect(calls).toEqual({ list: pages, get: metas });
  });
  test("concurrent requests share one build", async () => {
    const { calls, listPrefix } = setup();
    await Promise.all([listPrefix(""), listPrefix("demos/"), listPrefix("odd/")]);
    expect(calls.list).toBe(1);
  });
  test("short pages with include still read to the end", async () => {
    const seed = fixture();
    const { listPrefix } = setup(seed, { pageWithInclude: 300 });
    const listing = decodeListing(await (await listPrefix("ns-6/")).json());
    expect(listing.entries.length).toBe(seed.filter((o) => /^ns-6\/share-\d+\/_meta\.json$/.test(o.key)).length);
  });
  test("10k-child folder", async () => {
    const { listPrefix } = setup([...smallFixture(), ...bigFolder()]);
    const started = performance.now();
    const response = await listPrefix(BIG_FOLDER);
    const body = await response.text();
    const listing = decodeListing(JSON.parse(body));
    expect(listing.entries).toHaveLength(BIG_COUNT);
    console.log(`10k folder: ${(body.length / 1024).toFixed(0)} KB JSON, ${(performance.now() - started).toFixed(0)} ms cold`);
  });
});

test("a listing carries the gate's email", async () => {
  const listing = decodeListing(await (await setup().listPrefix("")).json());
  expect(listing.email).toBe("me@example.com");
});

test("fresh=1 rebuilds the index; a plain request reuses it", async () => {
  const { calls, get, listPrefix } = setup();
  await listPrefix("");
  await listPrefix("demos/");
  expect(calls.list).toBe(1);
  expect((await get("/admin/api/list?prefix=&fresh=1")).status).toBe(200);
  expect(calls.list).toBe(2);
});

test("a failed _meta.json read is not cached: the next request rebuilds", async () => {
  const fake = fakeBucket(smallFixture());
  let failures = 1;
  const bucket = {
    ...fake.bucket,
    get: (key: string) => (failures-- > 0 ? Promise.reject(new Error("transient")) : fake.bucket.get(key)),
  };
  const api = makeApi();
  apis.push(api);
  const get = () =>
    api.fetch({ request: new Request("https://share.example/admin/api/list?prefix="), bucket, email: "me@example.com" });
  expect((await get()).status).toBe(500);
  expect((await get()).status).toBe(200);
});

test("since rebuilds an index older than it, and only then", async () => {
  const { calls, get, listPrefix } = setup();
  const { indexedAt } = decodeListing(await (await listPrefix("")).json());
  await get(`/admin/api/list?prefix=demos/&since=${encodeURIComponent(indexedAt)}`);
  expect(calls.list).toBe(1);
  const later = new Date(Date.parse(indexedAt) + 1000).toISOString();
  const listing = decodeListing(await (await get(`/admin/api/list?prefix=&since=${encodeURIComponent(later)}`)).json());
  expect(calls.list).toBe(2);
  expect(listing.indexedAt >= indexedAt).toBe(true);
});
