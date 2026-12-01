import type { FakeObject } from "./fake-bucket.ts";

const meta = (title: string, entry = "index.html") =>
  JSON.stringify({
    title,
    entry,
    source: "/tmp/x",
    host: "studio",
    createdAt: "2026-10-01T00:00:00.000Z",
    updatedAt: "2026-10-02T00:00:00.000Z",
  });

const at = (day: number) => new Date(Date.UTC(2026, 9, day));

/** A share folder with a site (`index.html` + assets). */
const site = (prefix: string, title: string, files = 3): FakeObject[] => [
  { key: `${prefix}_meta.json`, body: meta(title) },
  { key: `${prefix}index.html`, body: "<h1>hi</h1>", contentType: "text/html", uploaded: at(2) },
  ...Array.from({ length: files - 1 }, (_, i) => ({
    key: `${prefix}assets/part-${i}.js`,
    size: 1000 + i,
    contentType: "text/javascript",
    uploaded: at(1),
  })),
];

/** Bucket keys that break naive path handling. */
export const ODD_KEYS = {
  space: "odd/with space.txt",
  nfc: "odd/café.txt",
  nfd: "odd/café.txt",
  hash: "odd/a#b.txt",
  question: "odd/a?b.txt",
  percent: "odd/100%.txt",
  plus: "odd/a+b.txt",
  backslash: "odd/back\\slash.txt",
  bidi: "odd/‮txt.exe",
  long: `odd/${"x".repeat(1000 - "odd/".length)}`,
  fileA: "odd/a",
  folderA: "odd/a/inner.txt",
  dot: "odd/./dot.txt",
  dotdot: "odd/../up.txt",
  empty: "odd//empty.txt",
} as const;

export const BIG_FOLDER = "big/many/";
export const BIG_COUNT = 10_000;

export const smallFixture = (): FakeObject[] => [
  ...site("demos/landing-k3f9/", "Landing page", 4),
  { key: "demos/clip-a1b2/_meta.json", body: meta("A clip", "clip.mp4") },
  { key: "demos/clip-a1b2/clip.mp4", size: 5_000_000, contentType: "video/mp4", uploaded: at(5) },
  { key: "demos/broken-0000/_meta.json", body: "{ not json" },
  { key: "demos/broken-0000/page.html", body: "<p>x</p>", contentType: "text/html" },
  { key: "demos/only-meta-1111/_meta.json", body: meta("Only meta") },
  { key: "_crawl/demos/landing-k3f9", body: "" },
  { key: "_crawl/open", body: "" },
  { key: "open/notes/readme.md", body: "# hi", contentType: "text/markdown" },
  { key: "empty-marker/", body: "" },
  { key: "markers/", body: "" },
  { key: "markers/real/file.txt", body: "x" },
  { key: "junk/tmp-2222/_meta.json", body: meta("Scratch", "shot.png") },
  { key: "junk/tmp-2222/shot.png", size: 2048, contentType: "image/png", uploaded: at(20) },
  { key: "plain/index.html", body: "<p>plain</p>", contentType: "text/html" },
  { key: "plain/style.css", body: "p{}", contentType: "text/css" },
  { key: "nosite/data.json", body: "{}", contentType: "application/json" },
  { key: "robots.txt", body: "shadowed" },
  { key: "favicon.svg", body: "<svg/>", contentType: "image/svg+xml" },
  { key: "top.txt", body: "root file" },
  { key: "_meta.json", body: meta("root is not a share") },
  { key: "admin/secret.txt", body: "hidden url" },
  ...Object.values(ODD_KEYS).map((key) => ({ key, body: key })),
];

/** About 2k keys across namespaces, plus the small fixture. */
export const fixture = (): FakeObject[] => [
  ...smallFixture(),
  ...Array.from({ length: 200 }, (_, i) => site(`ns-${i % 7}/share-${i}/`, `Share ${i}`, 9)).flat(),
];

export const bigFolder = (): FakeObject[] =>
  Array.from({ length: BIG_COUNT }, (_, i) => ({ key: `${BIG_FOLDER}file-${String(i).padStart(5, "0")}.txt`, size: 10 }));
