import { ADMIN_PATH, publicPath } from "../../skills/share/scripts/meta.ts";
import { isCrawlable } from "../robots.ts";
import type { BucketIndex, FolderNode, IndexedFile } from "./index.ts";
import type { Entry, Folder, File, Listing, Robots } from "./schema.ts";

/** Root paths the Worker answers itself, so an object stored there is never served. */
const SHADOWED_ROOT = new Set(["robots.txt", "favicon.svg"]);

/** Last segment of a key; folder keys drop their trailing `/`. */
export const nameOf = (key: string) => (key.endsWith("/") ? key.slice(0, -1) : key).split("/").at(-1) ?? "";

export const encodePath = (key: string) => `/${key.split("/").map(encodeURIComponent).join("/")}`;

/** True when a public URL can reach `key`: not shadowed by a Worker route, no `.`, `..` or empty segment. */
export const isReachable = (key: string) => {
  const segments = (key.endsWith("/") ? key.slice(0, -1) : key).split("/");
  if (segments[0] === ADMIN_PATH) return false;
  if (segments.length === 1 && SHADOWED_ROOT.has(key)) return false;
  return segments.every((s) => s !== "" && s !== "." && s !== "..");
};

const robotsOf = (crawl: readonly string[], key: string): Robots => {
  if (key.endsWith("/") && crawl.includes(key)) return "allow";
  return isCrawlable(crawl, key) ? "inherited" : "deny";
};

const folderUrl = (node: FolderNode) => {
  if (!isReachable(node.key)) return null;
  if (node.share?.metaValid) return publicPath(node.key, node.share.entry);
  return node.hasIndexHtml ? encodePath(node.key) : null;
};

export const toFolder = (index: BucketIndex, node: FolderNode): Folder => ({
  _tag: "Folder",
  key: node.key,
  name: nameOf(node.key),
  url: folderUrl(node),
  files: node.files,
  bytes: node.bytes,
  modified: node.modified,
  robots: robotsOf(index.crawl, node.key),
  share: node.share,
});

export const toFile = (index: BucketIndex, file: IndexedFile): File => ({
  _tag: "File",
  key: file.key,
  name: nameOf(file.key),
  url: isReachable(file.key) ? encodePath(file.key) : null,
  size: file.size,
  modified: file.modified,
  contentType: file.contentType,
  robots: robotsOf(index.crawl, file.key),
});

/** A folder shows when it holds a visible file or a share, at any depth. */
export const isVisible = (node: FolderNode) => node.files > 0 || node.shares > 0;

export const isValidPrefix = (prefix: string) => prefix === "" || prefix.endsWith("/");

/** The listing of one folder, or undefined when it does not exist or has nothing to show. */
export const childrenOf = (index: BucketIndex, prefix: string): Listing | undefined => {
  const node = index.folders.get(prefix);
  if (!node || (prefix !== "" && !isVisible(node))) return undefined;
  const folders = Array.from(node.folders, (key) => index.folders.get(key))
    .filter((child): child is FolderNode => child !== undefined && isVisible(child))
    .map((child) => toFolder(index, child));
  const entries: Entry[] = [...folders, ...node.items.map((file) => toFile(index, file))];
  return {
    prefix,
    folder: prefix === "" ? null : toFolder(index, node),
    entries,
    indexedAt: index.indexedAt,
  };
};
