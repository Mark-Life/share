import type { Entry, Folder, Listing } from "../../src/api/schema.ts";
import { kindOf } from "./format.ts";

export const SORT_KEYS = ["name", "size", "modified", "kind"] as const;
export type SortKey = (typeof SORT_KEYS)[number];
export type SortDir = "asc" | "desc";
export interface Sort {
  readonly by: SortKey;
  readonly dir: SortDir;
}
export type View = "list" | "columns";

export const DEFAULT_SORT: Sort = { by: "name", dir: "asc" };

/** What the client knows about one folder's listing. */
export type Loaded =
  | { readonly _tag: "Loaded"; readonly listing: Listing }
  | { readonly _tag: "Loading" }
  | { readonly _tag: "Failed" };

export type Lookup = (prefix: string) => Loaded;

/** `a/b/c.txt` -> `a/b/`, `a/b/` -> `a/`, top level -> `""`. */
export const parentOf = (key: string) => {
  const trimmed = key.endsWith("/") ? key.slice(0, -1) : key;
  const slash = trimmed.lastIndexOf("/");
  return slash === -1 ? "" : trimmed.slice(0, slash + 1);
};

export const isFolderKey = (key: string) => key.endsWith("/");

/** Every folder prefix from the root down to `key`'s parent, root excluded: `a/b/c` -> [`a/`, `a/b/`]. */
export const ancestorsOf = (key: string) => {
  const chain: string[] = [];
  for (let at = parentOf(key); at !== ""; at = parentOf(at)) chain.unshift(at);
  return chain;
};

/** What a row shows first: a share's title, else the name. Sorting and typeahead use it too. */
export const labelOf = (e: Entry) => (e._tag === "Folder" && e.share ? e.share.title : e.name);

const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });
const byName = (a: Entry, b: Entry) =>
  collator.compare(labelOf(a).normalize("NFC"), labelOf(b).normalize("NFC")) ||
  (a.key < b.key ? -1 : a.key > b.key ? 1 : 0);

const sizeOf = (e: Entry) => (e._tag === "Folder" ? e.bytes : e.size);
const modifiedOf = (e: Entry) => e.modified ?? "";

const primary: Record<SortKey, (a: Entry, b: Entry) => number> = {
  name: () => 0,
  size: (a, b) => sizeOf(a) - sizeOf(b),
  modified: (a, b) => (modifiedOf(a) < modifiedOf(b) ? -1 : modifiedOf(a) > modifiedOf(b) ? 1 : 0),
  kind: (a, b) => collator.compare(kindOf(a), kindOf(b)),
};

const sortUncached = (entries: readonly Entry[], sort: Sort) => {
  const sign = sort.dir === "asc" ? 1 : -1;
  const groupFolders = sort.by !== "modified";
  return entries.toSorted((a, b) => {
    if (groupFolders && a._tag !== b._tag) return a._tag === "Folder" ? -1 : 1;
    return sign * (primary[sort.by](a, b) || byName(a, b));
  });
};

// listings are immutable query results, so each array sorts once per order
const sorted = new WeakMap<readonly Entry[], Map<string, readonly Entry[]>>();

/** Finder order: folders first except by date, then the sort key, ties by name and key. */
export const sortEntries = (entries: readonly Entry[], sort: Sort): readonly Entry[] => {
  const byOrder = sorted.get(entries) ?? new Map<string, readonly Entry[]>();
  sorted.set(entries, byOrder);
  const order = `${sort.by}-${sort.dir}`;
  const cached = byOrder.get(order);
  if (cached) return cached;
  const result = sortUncached(entries, sort);
  byOrder.set(order, result);
  return result;
};

export type Row =
  | {
      readonly _tag: "Entry";
      readonly entry: Entry;
      readonly level: number;
      readonly posinset: number;
      readonly setsize: number;
      readonly expanded: boolean;
    }
  | { readonly _tag: "Status"; readonly parent: string; readonly level: number; readonly status: "loading" | "error" };

/** Rows of the list view: `root`'s children, with expanded folders' children inline below them. */
export const visibleRows = ({
  root,
  lookup,
  expanded,
  sort,
}: {
  root: string;
  lookup: Lookup;
  expanded: ReadonlySet<string>;
  sort: Sort;
}) => {
  const rows: Row[] = [];
  const walk = (prefix: string, level: number) => {
    const loaded = lookup(prefix);
    if (loaded._tag !== "Loaded") {
      if (level > 1) rows.push({ _tag: "Status", parent: prefix, level, status: loaded._tag === "Loading" ? "loading" : "error" });
      return;
    }
    const entries = sortEntries(loaded.listing.entries, sort);
    entries.forEach((entry, i) => {
      const open = entry._tag === "Folder" && expanded.has(entry.key);
      rows.push({ _tag: "Entry", entry, level, posinset: i + 1, setsize: entries.length, expanded: open });
      if (open) walk(entry.key, level + 1);
    });
  };
  walk(root, 1);
  return rows;
};

export const entryRows = (rows: readonly Row[]) => rows.flatMap((row) => (row._tag === "Entry" ? [row] : []));
export type EntryRow = ReturnType<typeof entryRows>[number];

export type Move = "up" | "down" | "home" | "end" | "pageUp" | "pageDown";
export const PAGE_ROWS = 20;

/** The key a move lands on, among `keys` in display order. No selection: down/home pick the first. */
export const nextFocus = (keys: readonly string[], selected: string | null, move: Move) => {
  if (keys.length === 0) return null;
  const last = keys.length - 1;
  const at = selected === null ? -1 : keys.indexOf(selected);
  const clamp = (i: number) => keys[Math.max(0, Math.min(last, i))] ?? null;
  switch (move) {
    case "home":
      return clamp(0);
    case "end":
      return clamp(last);
    case "up":
      return at === -1 ? clamp(last) : clamp(at - 1);
    case "down":
      return clamp(at + 1);
    case "pageUp":
      return clamp(at === -1 ? 0 : at - PAGE_ROWS);
    case "pageDown":
      return clamp(at + PAGE_ROWS);
  }
};

/** Column view: the folder shown in each column, from `path` down to the selected folder. */
export const columnChain = (path: string, selected: string | null) => {
  if (selected === null || !selected.startsWith(path) || selected === path) return [path];
  const deeper = [...ancestorsOf(selected), ...(isFolderKey(selected) ? [selected] : [])].filter(
    (prefix) => prefix.length > path.length
  );
  return [path, ...deeper];
};

/** Prefixes whose listings the browser needs: root for the sidebar, the path, open folders, the columns. */
export const neededPrefixes = ({
  path,
  view,
  expanded,
  selected,
}: {
  path: string;
  view: View;
  expanded: readonly string[];
  selected: string | null;
}) => {
  const wanted = ["", path, ...(view === "list" ? expanded : columnChain(path, selected))];
  return [...new Set(wanted)];
};

export const findEntry = (lookup: Lookup, key: string): Entry | undefined => {
  const loaded = lookup(parentOf(key));
  return loaded._tag === "Loaded" ? loaded.listing.entries.find((e) => e.key === key) : undefined;
};

export const folderEntry = (lookup: Lookup, prefix: string): Folder | null => {
  const loaded = lookup(prefix);
  return loaded._tag === "Loaded" ? loaded.listing.folder : null;
};

export interface Location {
  readonly path: string;
  readonly view: View;
  readonly sort: Sort;
}

const encodePrefix = (prefix: string) =>
  prefix === "" ? "/" : `/${prefix.slice(0, -1).split("/").map(encodeURIComponent).join("/")}/`;

const decodePrefix = (raw: string) => {
  const trimmed = raw.replace(/^\//, "");
  if (trimmed === "") return "";
  const body = trimmed.endsWith("/") ? trimmed.slice(0, -1) : trimmed;
  return `${body.split("/").map(decodeURIComponent).join("/")}/`;
};

/** `#/<seg>/<seg>/?view=columns&sort=size-desc`; each segment is percent-encoded so `#`, `?`, `%` and `/` round-trip. */
export const encodeHash = ({ path, view, sort }: Location) => {
  const params = new URLSearchParams();
  if (view !== "list") params.set("view", view);
  if (sort.by !== DEFAULT_SORT.by || sort.dir !== DEFAULT_SORT.dir) params.set("sort", `${sort.by}-${sort.dir}`);
  const query = params.toString();
  return `#${encodePrefix(path)}${query === "" ? "" : `?${query}`}`;
};

const isSortKey = (value: string): value is SortKey => (SORT_KEYS as readonly string[]).includes(value);

export const decodeHash = (hash: string): Location => {
  const body = hash.replace(/^#/, "");
  const q = body.indexOf("?");
  const [rawPath, rawQuery] = q === -1 ? [body, ""] : [body.slice(0, q), body.slice(q + 1)];
  const params = new URLSearchParams(rawQuery);
  const [by = "", dir = ""] = (params.get("sort") ?? "").split("-");
  let path = "";
  try {
    path = decodePrefix(rawPath);
  } catch {
    path = "";
  }
  return {
    path,
    view: params.get("view") === "columns" ? "columns" : "list",
    sort: isSortKey(by) && (dir === "asc" || dir === "desc") ? { by, dir } : DEFAULT_SORT,
  };
};
