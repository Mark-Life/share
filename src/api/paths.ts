import { ADMIN_PATH } from "../../skills/share/scripts/meta.ts";

/** Where the admin JSON API lives; under the admin path so Cloudflare Access covers it. */
export const API_PREFIX = `/${ADMIN_PATH}/api`;

/** Root files the Worker answers itself, so an object stored at the same key is never served. */
export const WORKER_FILES = { robots: "robots.txt", favicon: "favicon.svg" } as const;

/** `a/b/c.txt` -> `a/b/`, `a/b/` -> `a/`, top level -> `""`. */
export const parentOf = (key: string) => {
  const trimmed = key.endsWith("/") ? key.slice(0, -1) : key;
  const slash = trimmed.lastIndexOf("/");
  return slash === -1 ? "" : trimmed.slice(0, slash + 1);
};

export const nameOf = (key: string) => (key.endsWith("/") ? key.slice(0, -1) : key).split("/").at(-1) ?? "";
