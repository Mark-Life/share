import { JUNK_DAYS, JUNK_NS } from "../../skills/share/scripts/meta.ts";
import type { Entry } from "../../src/api/schema.ts";

export const JUNK_PREFIX = `${JUNK_NS}/`;
const DAY_MS = 24 * 60 * 60 * 1000;

export type PreviewKind = "image" | "video" | "audio" | "pdf" | "html" | "text" | "none";

/**
 * Finder kind and Quick Look preview by extension. CSV previews as `none`: browsers download
 * `text/csv` instead of showing it, and the sandboxed frame blocks the download, so it would stay blank.
 */
const BY_EXTENSION: Readonly<Record<string, readonly [kind: string, preview: PreviewKind]>> = {
  html: ["HTML document", "html"],
  htm: ["HTML document", "html"],
  css: ["CSS stylesheet", "text"],
  js: ["JavaScript", "text"],
  mjs: ["JavaScript", "text"],
  ts: ["TypeScript", "text"],
  json: ["JSON", "text"],
  md: ["Markdown", "text"],
  txt: ["Plain text", "text"],
  csv: ["CSV", "none"],
  pdf: ["PDF document", "pdf"],
  png: ["PNG image", "image"],
  jpg: ["JPEG image", "image"],
  jpeg: ["JPEG image", "image"],
  gif: ["GIF image", "image"],
  webp: ["WebP image", "image"],
  avif: ["AVIF image", "image"],
  svg: ["SVG image", "image"],
  ico: ["Icon", "image"],
  mp4: ["MPEG-4 movie", "video"],
  mov: ["QuickTime movie", "video"],
  webm: ["WebM movie", "video"],
  mp3: ["MP3 audio", "audio"],
  wav: ["WAV audio", "audio"],
  zip: ["ZIP archive", "none"],
  woff2: ["Web font", "none"],
  woff: ["Web font", "none"],
};

const extensionOf = (name: string) => {
  const dot = name.lastIndexOf(".");
  return dot <= 0 ? "" : name.slice(dot + 1).toLowerCase();
};

/** The media type without parameters: `text/html; charset=utf-8` -> `text/html`. */
const mediaType = (contentType: string | null) => contentType?.split(";")[0]?.trim().toLowerCase() ?? "";

const BY_MEDIA_TYPE: ReadonlyArray<readonly [prefix: string, kind: string, preview: PreviewKind]> = [
  ["image/", "Image", "image"],
  ["video/", "Movie", "video"],
  ["audio/", "Audio", "audio"],
  ["text/html", "HTML document", "html"],
  ["text/csv", "CSV", "none"],
  ["text/", "Text", "text"],
  ["application/pdf", "PDF document", "pdf"],
];

const byMediaType = (contentType: string | null) => {
  const type = mediaType(contentType);
  return type === "" ? undefined : BY_MEDIA_TYPE.find(([prefix]) => type.startsWith(prefix));
};

export const kindOf = (entry: Entry) => {
  if (entry._tag === "Folder") return entry.share ? "Share" : "Folder";
  const ext = extensionOf(entry.name);
  const known = BY_EXTENSION[ext]?.[0] ?? byMediaType(entry.contentType)?.[1];
  if (known) return known;
  return ext === "" ? "Document" : `${ext.toUpperCase()} file`;
};

const SIZE_UNITS = ["KB", "MB", "GB", "TB"] as const;

/** Finder sizes: base 1000, "Zero bytes", "512 bytes", "1.2 MB". */
export const formatSize = (bytes: number) => {
  if (bytes === 0) return "Zero bytes";
  if (bytes < 1000) return `${bytes} ${bytes === 1 ? "byte" : "bytes"}`;
  let value = bytes / 1000;
  let unit = 0;
  while (value >= 1000 && unit < SIZE_UNITS.length - 1) {
    value /= 1000;
    unit += 1;
  }
  const digits = value < 10 ? 1 : 0;
  return `${value.toFixed(digits).replace(/\.0$/, "")} ${SIZE_UNITS[unit]}`;
};

const time = new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" });
const day = new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short", year: "numeric" });

const startOfDay = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();

/** "Today at 14:05", "Yesterday at 09:12", or "3 Oct 2026 at 18:40". */
export const formatDate = (iso: string, now: Date) => {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "--";
  const days = Math.round((startOfDay(now) - startOfDay(date)) / DAY_MS);
  const label = days === 0 ? "Today" : days === 1 ? "Yesterday" : day.format(date);
  return `${label} at ${time.format(date)}`;
};

export const isJunk = (key: string) => key.startsWith(JUNK_PREFIX);

/** When the lifecycle rule deletes a `junk/` object: upload + 30 days (R2 may lag up to a day). */
export const junkExpiry = (uploadedIso: string) => new Date(new Date(uploadedIso).getTime() + JUNK_DAYS * DAY_MS);

export const JUNK_NOTE = `Deleted ${JUNK_DAYS} days after upload`;

/**
 * How Quick Look shows an entry. Folders with a public page preview as HTML. The PDF frame cannot be
 * sandboxed (browser viewers refuse it), so `pdf` needs the stored type to be `application/pdf`:
 * a `.pdf` stored as HTML would run on the admin origin. A share's entry type is unknown, so no PDF there.
 */
export const previewKind = (entry: Entry): PreviewKind => {
  if (entry.url === null) return "none";
  if (entry._tag === "Folder") {
    if (!entry.share) return "html";
    const ext = extensionOf(entry.share.entry);
    const kind = ext === "" ? "html" : (BY_EXTENSION[ext]?.[1] ?? "none");
    return kind === "pdf" ? "none" : kind;
  }
  const byType = byMediaType(entry.contentType)?.[2];
  const kind = BY_EXTENSION[extensionOf(entry.name)]?.[1] ?? byType ?? "none";
  return kind === "pdf" && mediaType(entry.contentType) !== "application/pdf" ? (byType ?? "none") : kind;
};

const BIDI_CONTROLS = /[‎‏‪-‮⁦-⁩]/g;

/** A name as text to show: bidi controls become visible `[U+202E]` marks, so `‮txt.exe` cannot pose as `exe.txt`. */
export const shownName = (name: string) =>
  name === ""
    ? "(no name)"
    : name.replace(BIDI_CONTROLS, (c) => `[U+${c.codePointAt(0)?.toString(16).toUpperCase().padStart(4, "0")}]`);
