import type { Entry } from "../../src/api/schema.ts";

const JUNK_PREFIX = "junk/";
const JUNK_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;

const KIND_BY_EXTENSION: Readonly<Record<string, string>> = {
  html: "HTML document",
  htm: "HTML document",
  css: "CSS stylesheet",
  js: "JavaScript",
  mjs: "JavaScript",
  ts: "TypeScript",
  json: "JSON",
  md: "Markdown",
  txt: "Plain text",
  csv: "CSV",
  pdf: "PDF document",
  png: "PNG image",
  jpg: "JPEG image",
  jpeg: "JPEG image",
  gif: "GIF image",
  webp: "WebP image",
  avif: "AVIF image",
  svg: "SVG image",
  ico: "Icon",
  mp4: "MPEG-4 movie",
  mov: "QuickTime movie",
  webm: "WebM movie",
  mp3: "MP3 audio",
  wav: "WAV audio",
  zip: "ZIP archive",
  woff2: "Web font",
  woff: "Web font",
};

export const extensionOf = (name: string) => {
  const dot = name.lastIndexOf(".");
  return dot <= 0 ? "" : name.slice(dot + 1).toLowerCase();
};

/** Finder-style kind: "Folder", "Share", or a document kind from the extension or content type. */
export const kindOf = (entry: Entry) => {
  if (entry._tag === "Folder") return entry.share ? "Share" : "Folder";
  const known = KIND_BY_EXTENSION[extensionOf(entry.name)];
  if (known) return known;
  const type = entry.contentType?.split(";")[0]?.trim();
  if (type?.startsWith("image/")) return "Image";
  if (type?.startsWith("video/")) return "Movie";
  if (type?.startsWith("audio/")) return "Audio";
  if (type?.startsWith("text/")) return "Text";
  const ext = extensionOf(entry.name);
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

export const isJunk = (key: string) => key === JUNK_PREFIX || key.startsWith(JUNK_PREFIX);

/** When the lifecycle rule deletes a `junk/` object: upload + 30 days (R2 may lag up to a day). */
export const junkExpiry = (uploadedIso: string) => new Date(new Date(uploadedIso).getTime() + JUNK_DAYS * DAY_MS);

export const JUNK_NOTE = `Deleted ${JUNK_DAYS} days after upload`;

export type PreviewKind = "image" | "video" | "audio" | "pdf" | "html" | "text" | "none";

const PREVIEW_BY_EXTENSION: Readonly<Record<string, PreviewKind>> = {
  png: "image",
  jpg: "image",
  jpeg: "image",
  gif: "image",
  webp: "image",
  avif: "image",
  svg: "image",
  ico: "image",
  mp4: "video",
  mov: "video",
  webm: "video",
  mp3: "audio",
  wav: "audio",
  pdf: "pdf",
  html: "html",
  htm: "html",
  txt: "text",
  md: "text",
  json: "text",
  csv: "text",
  css: "text",
  js: "text",
  ts: "text",
};

/** How Quick Look shows an entry. Folders with a public page preview as HTML. */
export const previewKind = (entry: Entry): PreviewKind => {
  if (entry.url === null) return "none";
  if (entry._tag === "Folder") {
    if (!entry.share) return "html";
    const ext = extensionOf(entry.share.entry);
    return ext === "" ? "html" : (PREVIEW_BY_EXTENSION[ext] ?? "none");
  }
  const byName = PREVIEW_BY_EXTENSION[extensionOf(entry.name)];
  if (byName) return byName;
  const type = entry.contentType ?? "";
  if (type.startsWith("image/")) return "image";
  if (type.startsWith("video/")) return "video";
  if (type.startsWith("audio/")) return "audio";
  if (type.startsWith("text/html")) return "html";
  if (type.startsWith("text/")) return "text";
  return type === "application/pdf" ? "pdf" : "none";
};

const BIDI_CONTROLS = /[‎‏‪-‮⁦-⁩]/g;

/** A name as text to show: bidi controls become visible `[U+202E]` marks, so `‮txt.exe` cannot pose as `exe.txt`. */
export const shownName = (name: string) =>
  name === ""
    ? "(no name)"
    : name.replace(BIDI_CONTROLS, (c) => `[U+${c.codePointAt(0)?.toString(16).toUpperCase().padStart(4, "0")}]`);
