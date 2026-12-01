import type { Entry, Folder, Listing } from "../../src/api/schema.ts";
import { sizeText } from "./EntryParts.ts";
import { formatSize, JUNK_PREFIX, shownName } from "./format.ts";
import { Icon, type IconName } from "./icons.ts";
import { BrowserMessage, type BrowserModel, type H } from "./model.ts";
import { isSortKey, SORT_KEYS, sortEntries, type Sort, type SortKey, type View } from "./tree.ts";

const TOOL = "inline-flex h-7 items-center justify-center gap-1 rounded-md px-2 text-muted-foreground hover:bg-muted hover:text-foreground";

const MAC = /Mac|iPhone|iPad/.test(navigator.userAgent);
const ALT = MAC ? "Option" : "Alt";
const MOD = MAC ? "Command" : "Control";

const VIEWS: ReadonlyArray<readonly [View, IconName, string]> = [
  ["list", "list", `List view (${ALT}+1)`],
  ["columns", "columns", `Column view (${ALT}+2)`],
];

const ViewToggle = (h: H, view: View) =>
  h.div.class("flex rounded-md border p-0.5").attrs({ role: "group", "aria-label": "View" }).children(
    VIEWS.map(([value, icon, label]) =>
      h.button
        .key(value)
        .class(
          "inline-flex h-6 w-8 items-center justify-center rounded-sm",
          view === value ? "bg-secondary text-foreground" : "text-muted-foreground hover:text-foreground"
        )
        .attrs({ type: "button", title: label, "aria-label": label, "aria-pressed": String(view === value) })
        .on("click", BrowserMessage.ClickedViewButton({ view: value }))
        .children(Icon(h, icon))
    )
  );

/** `a/b/` -> [["a", "a/"], ["b", "a/b/"]] */
const crumbs = (path: string) =>
  path === ""
    ? []
    : path
        .slice(0, -1)
        .split("/")
        .map((name, i, all) => [name, `${all.slice(0, i + 1).join("/")}/`] as const);

const PathBar = (h: H, path: string) =>
  h.nav.class("flex min-w-0 flex-1 items-center gap-0.5 overflow-hidden").attrs({ "aria-label": "Path" }).children(
    h.ol.class("flex min-w-0 items-center gap-0.5").children(
      [["share", ""] as const, ...crumbs(path)].map(([name, prefix], i, all) =>
        h.li.key(prefix).class("flex min-w-0 items-center gap-0.5").children(
          i > 0 && Icon(h, "chevron", "size-3 text-muted-foreground"),
          h.button
            .class(
              "truncate rounded-sm px-1.5 py-0.5 hover:bg-muted",
              i === all.length - 1 ? "font-semibold" : "text-muted-foreground"
            )
            .attrs({
              type: "button",
              title: i === 0 ? "share" : shownName(name),
              ...(i === 0 ? { "aria-label": "share" } : {}),
              ...(i === all.length - 1 ? { "aria-current": "location" } : {}),
            })
            .on("click", BrowserMessage.ClickedPathLink({ prefix }))
            .children(i === 0 ? Icon(h, "home", "size-3.5") : h.bdi(shownName(name)))
        )
      )
    )
  );

const SORT_LABELS: Record<SortKey, string> = { name: "Name", size: "Size", modified: "Date Modified", kind: "Kind" };

/** Column view has no header row, so its sort lives in the toolbar. */
const SortControl = (h: H, sort: Sort) =>
  h.div.class("flex items-center gap-0.5").children(
    h.select
      .class("h-7 rounded-md border bg-background px-1 text-xs")
      .attrs({ title: "Sort by", "aria-label": "Sort by" })
      .value(sort.by)
      .on("change", ({ value }) => (isSortKey(value) ? BrowserMessage.ChoseSortKey({ by: value }) : undefined))
      .children(SORT_KEYS.map((key) => h.option.key(key).attrs({ value: key }).children(SORT_LABELS[key]))),
    h.button
      .class(TOOL)
      .attrs({
        type: "button",
        title: sort.dir === "asc" ? "Ascending" : "Descending",
        "aria-label": sort.dir === "asc" ? "Sort ascending, switch to descending" : "Sort descending, switch to ascending",
      })
      .on("click", BrowserMessage.ClickedSortHeader({ by: sort.by }))
      .children(Icon(h, "chevron", sort.dir === "asc" ? "size-3 -rotate-90" : "size-3 rotate-90"))
  );

export const Toolbar = (h: H, { model, email }: { model: BrowserModel; email: string | null }) =>
  h.header.class("flex h-11 shrink-0 items-center gap-2 border-b bg-sidebar px-3").children(
    ViewToggle(h, model.view),
    PathBar(h, model.path),
    model.view === "columns" && SortControl(h, model.sort),
    h.button
      .class(TOOL)
      .attrs({ type: "button", title: "Refresh", "aria-label": "Refresh" })
      .on("click", BrowserMessage.ClickedRefresh())
      .children(Icon(h, "refresh")),
    email !== null && h.span.class("hidden truncate text-xs text-muted-foreground sm:inline").children(email),
    h.a
      .class(TOOL)
      .attrs({ href: "/cdn-cgi/access/logout", title: "Log out", "aria-label": "Log out" })
      .children(Icon(h, "logout"))
  );

const SidebarItem = (h: H, { name, prefix, icon, active }: { name: string; prefix: string; icon: IconName; active: boolean }) =>
  h.li.key(prefix).children(
    h.button
      .class(
        "flex min-h-6 w-full items-center gap-2 rounded-md px-2 text-left pointer-coarse:min-h-10",
        active ? "bg-sidebar-accent font-medium" : "hover:bg-sidebar-accent/60"
      )
      .attrs({ type: "button", title: shownName(name), ...(active ? { "aria-current": "page" } : {}) })
      .on("click", BrowserMessage.ClickedPathLink({ prefix }))
      .children(Icon(h, icon, "size-4 text-primary"), h.span.class("truncate").children(h.bdi(shownName(name))))
  );

export const Sidebar = (h: H, { root, path }: { root: Listing | null; path: string }) => {
  const top = root ? sortEntries(root.entries, { by: "name", dir: "asc" }).filter((e): e is Folder => e._tag === "Folder") : [];
  return h.aside.class("hidden w-52 shrink-0 overflow-y-auto border-r bg-sidebar p-2 md:block").attrs({ "aria-label": "Folders" }).children(
    h.p.class("px-2 pt-1 pb-1 text-[0.85rem] font-semibold text-muted-foreground").children("Locations"),
    h.ul.children(SidebarItem(h, { name: "share", prefix: "", icon: "home", active: path === "" })),
    h.p.class("px-2 pt-3 pb-1 text-[0.85rem] font-semibold text-muted-foreground").children("Folders"),
    h.ul.class("space-y-px").children(
      top.map((folder) =>
        SidebarItem(h, {
          name: folder.name,
          prefix: folder.key,
          icon: folder.key === JUNK_PREFIX ? "trash" : folder.share ? "share" : "folder",
          active: path.startsWith(folder.key),
        })
      )
    )
  );
};

export type Banner = "session" | "notFound";

export const BannerBar = (h: H, banner: Banner) =>
  h.div
    .class("flex shrink-0 items-center gap-2 border-b bg-accent px-3 py-1.5")
    .attrs({ role: "alert" })
    .children(
      Icon(h, "warning", "size-4 text-warning"),
      banner === "session"
        ? [
            h.span.class("flex-1").children("Session expired or the server is unreachable."),
            h.button
              .class("rounded-md border bg-background px-2 py-0.5 hover:bg-muted")
              .attrs({ type: "button" })
              .on("click", BrowserMessage.ClickedReload())
              .children("Reload"),
          ]
        : [
            h.span.class("flex-1").children("Folder not found."),
            h.button
              .class("rounded-md border bg-background px-2 py-0.5 hover:bg-muted")
              .attrs({ type: "button" })
              .on("click", BrowserMessage.ClickedPathLink({ prefix: "" }))
              .children("Go to the top"),
          ]
    );

export const StatusBar = (
  h: H,
  { listing, failed, selected }: { listing: Listing | null; failed: boolean; selected: Entry | undefined }
) => {
  const count = listing?.entries.length ?? 0;
  const bytes = listing?.folder?.bytes ?? listing?.entries.reduce((sum, e) => sum + (e._tag === "Folder" ? e.bytes : e.size), 0) ?? 0;
  return h.footer.class("flex min-h-6 shrink-0 items-center gap-3 border-t bg-sidebar px-3 text-[0.85rem] text-muted-foreground").children(
    h.span.children(listing ? `${count} ${count === 1 ? "item" : "items"}, ${formatSize(bytes)}` : failed ? "Could not load" : "Loading..."),
    selected &&
      h.span
        .class("min-w-0 truncate")
        .attrs({ title: shownName(selected.name) })
        .children("Selected: ", h.bdi(shownName(selected.name)), `, ${sizeText(selected)}`),
    h.span.class("flex-1"),
    listing && h.span.children(`Indexed ${new Date(listing.indexedAt).toLocaleTimeString()}`)
  );
};

export const KeyboardHelp = (h: H) =>
  h.p
    .attrs({ id: "keyboard-help" })
    .class("sr-only")
    .children(
      `Arrow keys move. Right and Left open and close folders. Enter opens. ${MOD} Down enters a folder, ${MOD} Up goes to its parent. ${MOD} C copies the URL. Space shows Quick Look. ${ALT} 1 and ${ALT} 2 switch views. Tab reaches the sort controls.`
    );
