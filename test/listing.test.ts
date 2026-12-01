import { describe, expect, test } from "bun:test";
import { buildIndex, sharePrefixes, shareFromMeta } from "../src/api/index.ts";
import { childrenOf, isReachable } from "../src/api/listing.ts";
import type { BucketObject } from "../src/api/bucket.ts";
import type { Entry, File, Folder, Listing } from "../src/api/schema.ts";
import { ODD_KEYS, smallFixture } from "./fixture.ts";

const objectsOf = (seed = smallFixture()): BucketObject[] =>
  seed.map((o) => ({
    key: o.key,
    size: o.size ?? new TextEncoder().encode(o.body ?? "").length,
    etag: "e",
    uploaded: o.uploaded ?? new Date("2026-11-01T12:00:00Z"),
    httpMetadata: { contentType: o.contentType },
  }));

const indexOf = (seed = smallFixture()) => {
  const bodies = new Map(seed.map((o) => [o.key, o.body ?? ""]));
  const objects = objectsOf(seed);
  const shares = new Map(sharePrefixes(objects).map((p) => [p, shareFromMeta(p, bodies.get(`${p}_meta.json`) ?? null)]));
  return buildIndex({ objects, shares, now: new Date("2026-12-01T00:00:00Z") });
};

const list = (prefix: string) => {
  const listing = childrenOf(indexOf(), prefix);
  if (!listing) throw new Error(`no listing for ${prefix}`);
  return listing;
};
const find = (listing: Pick<Listing, "entries">, name: string) => listing.entries.find((e) => e.name === name);
const folder = (listing: Pick<Listing, "entries">, name: string) => {
  const e = find(listing, name);
  if (e?._tag !== "Folder") throw new Error(`${name} is not a folder`);
  return e as Folder;
};
const file = (listing: Pick<Listing, "entries">, name: string) => {
  const e = find(listing, name);
  if (e?._tag !== "File") throw new Error(`${name} is not a file`);
  return e as File;
};
const names = (entries: readonly Entry[]) => entries.map((e) => e.name).sort();

describe("root listing", () => {
  const root = list("");
  test("hides _crawl, root _meta.json and folders with nothing visible", () => {
    expect(names(root.entries)).toEqual(
      ["admin", "demos", "favicon.svg", "junk", "markers", "nosite", "odd", "open", "plain", "robots.txt", "top.txt"].sort()
    );
    expect(root.folder).toBeNull();
  });
  test("shadowed root files and admin/ have no url", () => {
    expect(file(root, "robots.txt").url).toBeNull();
    expect(file(root, "favicon.svg").url).toBeNull();
    expect(folder(root, "admin").url).toBeNull();
    expect(file(root, "top.txt").url).toBe("/top.txt");
  });
  test("folders roll up files, bytes and newest date, without _meta.json", () => {
    const demos = folder(root, "demos");
    // landing 4 + clip 1 + broken 1
    expect(demos.files).toBe(6);
    expect(demos.bytes).toBe(11 + 1000 + 1001 + 1002 + 5_000_000 + 8);
    expect(demos.modified).toBe("2026-11-01T12:00:00.000Z");
  });
  test("robots: own marker allow, otherwise deny", () => {
    expect(folder(root, "open").robots).toBe("allow");
    expect(folder(root, "demos").robots).toBe("deny");
  });
});

describe("shares", () => {
  const demos = list("demos/");
  test("valid share has title, entry url and robots", () => {
    const landing = folder(demos, "landing-k3f9");
    expect(landing.share).toEqual({
      title: "Landing page",
      entry: "index.html",
      host: "studio",
      updatedAt: "2026-10-02T00:00:00.000Z",
      metaValid: true,
    });
    expect(landing.url).toBe("/demos/landing-k3f9/");
    expect(landing.robots).toBe("allow");
  });
  test("file share links to its entry", () => {
    expect(folder(demos, "clip-a1b2").url).toBe("/demos/clip-a1b2/clip.mp4");
  });
  test("broken meta falls back to the slug", () => {
    const broken = folder(demos, "broken-0000");
    expect(broken.share?.metaValid).toBe(false);
    expect(broken.share?.title).toBe("broken-0000");
    expect(broken.url).toBeNull();
  });
  test("share with only _meta.json shows with 0 files", () => {
    const only = folder(demos, "only-meta-1111");
    expect(only.files).toBe(0);
    expect(only.share?.title).toBe("Only meta");
    expect(childrenOf(indexOf(), "demos/only-meta-1111/")?.entries).toEqual([]);
  });
  test("listing of a share carries the share as folder", () => {
    const listing = list("demos/landing-k3f9/");
    expect(listing.folder?.share?.title).toBe("Landing page");
    expect(names(listing.entries)).toEqual(["assets", "index.html"]);
    expect(file(listing, "index.html").robots).toBe("inherited");
  });
});

describe("folders", () => {
  test("non-share folder with index.html gets a url, without one gets null", () => {
    const root = list("");
    expect(folder(root, "plain").url).toBe("/plain/");
    expect(folder(root, "nosite").url).toBeNull();
  });
  test("folder markers are not files", () => {
    expect(folder(list(""), "markers").files).toBe(1);
    expect(childrenOf(indexOf(), "empty-marker/")).toBeUndefined();
  });
  test("missing folder is undefined", () => {
    expect(childrenOf(indexOf(), "nope/")).toBeUndefined();
    expect(childrenOf(indexOf(), "_crawl/")).toBeUndefined();
  });
});

describe("odd keys", () => {
  const odd = list("odd/");
  test("urls encode each segment so the Worker decodes them back", () => {
    for (const key of [ODD_KEYS.space, ODD_KEYS.hash, ODD_KEYS.question, ODD_KEYS.percent, ODD_KEYS.plus, ODD_KEYS.nfc, ODD_KEYS.nfd, ODD_KEYS.bidi, ODD_KEYS.backslash]) {
      const entry = odd.entries.find((e) => e.key === key);
      expect(entry?.url).toBeString();
      const url = new URL(entry!.url!, "https://share.example");
      expect(decodeURIComponent(url.pathname.slice(1))).toBe(key);
      expect(url.search).toBe("");
      expect(url.hash).toBe("");
    }
  });
  test("NFC and NFD names stay two entries", () => {
    expect(odd.entries.filter((e) => e.name.normalize("NFC") === "café.txt")).toHaveLength(2);
  });
  test("file a next to folder a/", () => {
    expect(odd.entries.filter((e) => e.name === "a").map((e) => e._tag).sort()).toEqual(["File", "Folder"]);
  });
  test(". .. and empty segments have no url", () => {
    expect(isReachable(ODD_KEYS.dot)).toBe(false);
    expect(isReachable(ODD_KEYS.dotdot)).toBe(false);
    expect(isReachable(ODD_KEYS.empty)).toBe(false);
    expect(folder(odd, "").url).toBeNull();
    expect(folder(odd, ".").url).toBeNull();
  });
  test("1000-byte key lists", () => {
    expect(odd.entries.some((e) => e.key === ODD_KEYS.long)).toBe(true);
  });
});
