import { describe, expect, test } from "bun:test";
import type { File, Folder } from "../src/api/schema.ts";
import { formatDate, formatSize, isJunk, junkExpiry, kindOf, previewKind, shownName } from "../admin/src/format.ts";

const file = (name: string, contentType: string | null = null, url: string | null = `/${name}`): File => ({
  _tag: "File",
  key: name,
  name,
  url,
  size: 1,
  modified: "2026-10-01T00:00:00.000Z",
  contentType,
  robots: "deny",
});
const folder = (share: Folder["share"], url: string | null = "/f/"): Folder => ({
  _tag: "Folder",
  key: "f/",
  name: "f",
  url,
  files: 1,
  bytes: 1,
  modified: null,
  robots: "deny",
  share,
});
const share = (entry: string) => ({ title: "T", entry, host: "h", updatedAt: "", metaValid: true });

describe("formatSize", () => {
  test("Finder units, base 1000", () => {
    expect(formatSize(0)).toBe("Zero bytes");
    expect(formatSize(1)).toBe("1 byte");
    expect(formatSize(999)).toBe("999 bytes");
    expect(formatSize(1000)).toBe("1 KB");
    expect(formatSize(1234)).toBe("1.2 KB");
    expect(formatSize(5_000_000)).toBe("5 MB");
    expect(formatSize(123_456_789)).toBe("123 MB");
    expect(formatSize(2.5e12)).toBe("2.5 TB");
  });
});

describe("kindOf", () => {
  test("folders, shares, extensions and content types", () => {
    expect(kindOf(folder(null))).toBe("Folder");
    expect(kindOf(folder(share("index.html")))).toBe("Share");
    expect(kindOf(file("a.PNG"))).toBe("PNG image");
    expect(kindOf(file("blob", "video/mp4"))).toBe("Movie");
    expect(kindOf(file("x.bin"))).toBe("BIN file");
    expect(kindOf(file("Makefile"))).toBe("Document");
  });
});

describe("formatDate", () => {
  const now = new Date(2026, 11, 1, 15, 0);
  test("today, yesterday, older", () => {
    expect(formatDate(new Date(2026, 11, 1, 9, 5).toISOString(), now)).toStartWith("Today at ");
    expect(formatDate(new Date(2026, 10, 30, 23, 59).toISOString(), now)).toStartWith("Yesterday at ");
    expect(formatDate(new Date(2026, 9, 3, 18, 40).toISOString(), now)).toContain("2026 at ");
    expect(formatDate("nope", now)).toBe("--");
  });
});

describe("junk", () => {
  test("only the junk namespace", () => {
    expect(isJunk("junk/")).toBe(true);
    expect(isJunk("junk/a/b.png")).toBe(true);
    expect(isJunk("junkyard/a")).toBe(false);
  });
  test("expiry is upload + 30 days", () => {
    expect(junkExpiry("2026-11-01T00:00:00.000Z").toISOString()).toBe("2026-12-01T00:00:00.000Z");
  });
});

describe("previewKind", () => {
  test("by extension, content type and url", () => {
    expect(previewKind(file("a.svg"))).toBe("image");
    expect(previewKind(file("a.mp4"))).toBe("video");
    expect(previewKind(file("doc.pdf", "application/pdf"))).toBe("pdf");
    expect(previewKind(file("page.html"))).toBe("html");
    expect(previewKind(file("blob", "image/webp"))).toBe("image");
    expect(previewKind(file("x.bin"))).toBe("none");
    expect(previewKind(file("a.png", null, null))).toBe("none");
    expect(previewKind(folder(share("clip.mp4"), "/f/clip.mp4"))).toBe("video");
    expect(previewKind(folder(null))).toBe("html");
  });
  test("PDF frames need a stored application/pdf type", () => {
    expect(previewKind(file("doc.pdf"))).toBe("none");
    expect(previewKind(file("x.pdf", "text/html"))).toBe("html");
    expect(previewKind(file("blob", "application/pdf"))).toBe("pdf");
    expect(previewKind(folder(share("doc.pdf"), "/f/doc.pdf"))).toBe("none");
  });
  test("CSV has no preview: browsers download text/csv, and the sandbox blocks it", () => {
    expect(previewKind(file("data.csv"))).toBe("none");
    expect(previewKind(file("blob", "text/csv; charset=utf-8"))).toBe("none");
  });
  test("kind and preview come from one table", () => {
    expect(kindOf(file("a.mjs"))).toBe("JavaScript");
    expect(previewKind(file("a.mjs"))).toBe("text");
    expect(previewKind(file("blob", "TEXT/HTML; charset=utf-8"))).toBe("html");
  });
});

describe("shownName", () => {
  test("shows bidi controls and empty names", () => {
    expect(shownName("‮txt.exe")).toBe("[U+202E]txt.exe");
    expect(shownName("")).toBe("(no name)");
    expect(shownName("café.txt")).toBe("café.txt");
  });
});
