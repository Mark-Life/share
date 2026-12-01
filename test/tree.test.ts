import { describe, expect, test } from "bun:test";
import type { Entry, File, Folder, Listing } from "../src/api/schema.ts";
import {
  columnChain,
  decodeHash,
  DEFAULT_SORT,
  encodeHash,
  entryRows,
  neededPrefixes,
  nextFocus,
  sortEntries,
  visibleRows,
  type Loaded,
} from "../admin/src/tree.ts";
import { parentOf } from "../src/api/paths.ts";
import { ODD_KEYS } from "./fixture.ts";

const folder = (key: string, over: Partial<Folder> = {}): Folder => ({
  _tag: "Folder",
  key,
  name: key.slice(0, -1).split("/").at(-1) ?? "",
  url: null,
  files: 1,
  bytes: 100,
  modified: "2026-10-01T00:00:00.000Z",
  robots: "deny",
  share: null,
  ...over,
});
const file = (key: string, over: Partial<File> = {}): File => ({
  _tag: "File",
  key,
  name: key.split("/").at(-1) ?? "",
  url: `/${key}`,
  size: 10,
  modified: "2026-10-02T00:00:00.000Z",
  contentType: null,
  robots: "deny",
  ...over,
});
const listing = (prefix: string, entries: Entry[]): Listing => ({ prefix, folder: null, entries, indexedAt: "", email: "" });
const names = (entries: readonly Entry[]) => entries.map((e) => e.name);

describe("sortEntries", () => {
  const entries = [file("b10.txt", { size: 5 }), folder("z/", { bytes: 1 }), file("b9.txt", { size: 50 }), file("A.txt", { size: 7 })];
  test("name: folders first, numeric and case-insensitive", () => {
    expect(names(sortEntries(entries, DEFAULT_SORT))).toEqual(["z", "A.txt", "b9.txt", "b10.txt"]);
  });
  test("name desc keeps folders first", () => {
    expect(names(sortEntries(entries, { by: "name", dir: "desc" }))).toEqual(["z", "b10.txt", "b9.txt", "A.txt"]);
  });
  test("size uses folder rollups", () => {
    expect(names(sortEntries(entries, { by: "size", dir: "desc" }))).toEqual(["z", "b9.txt", "A.txt", "b10.txt"]);
  });
  test("modified has no folder grouping", () => {
    expect(names(sortEntries(entries, { by: "modified", dir: "asc" }))[0]).toBe("z");
    expect(names(sortEntries(entries, { by: "modified", dir: "desc" })).at(-1)).toBe("z");
  });
  test("NFC and NFD names sort together, ties fall back to key", () => {
    const sorted = sortEntries([file(ODD_KEYS.nfd), file("odd/b.txt"), file(ODD_KEYS.nfc)], DEFAULT_SORT);
    // equal after NFC, so the raw key decides: "e" + U+0301 sorts before U+00E9
    expect(sorted.map((e) => e.key)).toEqual(["odd/b.txt", ODD_KEYS.nfd, ODD_KEYS.nfc]);
  });
});

describe("visibleRows", () => {
  const data = new Map<string, Loaded>([
    ["", { _tag: "Loaded", listing: listing("", [folder("a/"), folder("b/"), file("c.txt")]) }],
    ["a/", { _tag: "Loaded", listing: listing("a/", [file("a/x.txt"), folder("a/deep/")]) }],
    ["b/", { _tag: "Loading" }],
  ]);
  const lookup = (prefix: string): Loaded => data.get(prefix) ?? { _tag: "Failed" };
  test("expanded folders show children inline, unloaded ones a loading row", () => {
    const rows = visibleRows({ root: "", lookup, expanded: new Set(["a/", "b/"]), sort: DEFAULT_SORT });
    expect(rows.map((r) => (r._tag === "Entry" ? `${r.level}:${r.entry.key}` : `${r.level}:${r.status}`))).toEqual([
      "1:a/",
      "2:a/deep/",
      "2:a/x.txt",
      "1:b/",
      "2:loading",
      "1:c.txt",
    ]);
    const a = rows[0];
    expect(a?._tag === "Entry" && a.expanded).toBe(true);
    expect(entryRows(rows).map((r) => [r.posinset, r.setsize])).toEqual([[1, 3], [1, 2], [2, 2], [2, 3], [3, 3]]);
  });
});

describe("keyboard moves", () => {
  const keys = Array.from({ length: 50 }, (_, i) => `k${i}`);
  test("up/down clamp at the ends", () => {
    expect(nextFocus(keys, null, "down")).toBe("k0");
    expect(nextFocus(keys, null, "up")).toBe("k49");
    expect(nextFocus(keys, "k0", "up")).toBe("k0");
    expect(nextFocus(keys, "k49", "down")).toBe("k49");
    expect(nextFocus(keys, "k3", "down")).toBe("k4");
  });
  test("home, end and pages", () => {
    expect(nextFocus(keys, "k10", "home")).toBe("k0");
    expect(nextFocus(keys, "k10", "end")).toBe("k49");
    expect(nextFocus(keys, "k10", "pageDown")).toBe("k30");
    expect(nextFocus(keys, "k10", "pageUp")).toBe("k0");
    expect(nextFocus([], null, "down")).toBeNull();
  });
});

describe("columns", () => {
  test("chain runs from the path to the selected folder", () => {
    expect(columnChain("", null)).toEqual([""]);
    expect(columnChain("", "a/b/c/x.txt")).toEqual(["", "a/", "a/b/", "a/b/c/"]);
    expect(columnChain("a/", "a/b/")).toEqual(["a/", "a/b/"]);
    expect(columnChain("a/", "z/q.txt")).toEqual(["a/"]);
  });
  test("needed prefixes are unique", () => {
    expect(neededPrefixes({ path: "", view: "list", expanded: ["a/", "a/"], selected: null })).toEqual(["", "a/"]);
    expect(neededPrefixes({ path: "a/", view: "columns", expanded: ["x/"], selected: "a/b/f" })).toEqual(["", "a/", "a/b/"]);
  });
  test("parentOf", () => {
    expect(parentOf("a/b/c.txt")).toBe("a/b/");
    expect(parentOf("a/b/")).toBe("a/");
    expect(parentOf("a/")).toBe("");
    expect(parentOf("c.txt")).toBe("");
  });
});

describe("hash", () => {
  test("defaults stay out of the hash", () => {
    expect(encodeHash({ path: "", view: "list", sort: DEFAULT_SORT })).toBe("#/");
    expect(decodeHash("")).toEqual({ path: "", view: "list", sort: DEFAULT_SORT });
  });
  test("view and sort round-trip", () => {
    const loc = { path: "demos/", view: "columns", sort: { by: "size", dir: "desc" } } as const;
    expect(encodeHash(loc)).toBe("#/demos/?view=columns&sort=size-desc");
    expect(decodeHash(encodeHash(loc))).toEqual(loc);
  });
  test("odd folder names round-trip", () => {
    for (const path of ["a#b/", "a?b/c/", "100%/", "a+b/", "with space/", "café/", "café/", "a//", "x/../", "‮evil/"]) {
      const loc = { path, view: "list", sort: DEFAULT_SORT } as const;
      const hash = encodeHash(loc);
      expect(new URL(`https://x.test/admin/${hash}`).hash).toBe(hash);
      expect(decodeHash(hash).path).toBe(path);
    }
  });
  test("garbage falls back to defaults", () => {
    expect(decodeHash("#/%E0%A4%A/?sort=nope-up&view=grid")).toEqual({ path: "", view: "list", sort: DEFAULT_SORT });
  });
});
