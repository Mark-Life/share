import type { Entry } from "../../src/api/schema.ts";
import { formatDate, formatSize, isJunk, JUNK_NOTE, JUNK_PREFIX, junkExpiry, previewKind, shownName } from "./format.ts";
import { Icon, type IconName } from "./icons.ts";
import { BrowserMessage, type H } from "./model.ts";

const iconOf = (entry: Entry): IconName => {
  if (entry._tag === "Folder") return entry.share ? "share" : entry.key === JUNK_PREFIX ? "trash" : "folder";
  const kind = previewKind(entry);
  return kind === "image" ? "image" : kind === "video" ? "video" : "file";
};

/**
 * Row look by state. Focus shows as an outline, so a focused row differs from a selected one. In forced
 * colors, selection keeps the system Highlight, and open folders get an outline, since author backgrounds go.
 */
export const rowState = (state: "selected" | "open" | "none") =>
  [
    "outline-none focus-visible:outline-solid focus-visible:outline-2 focus-visible:-outline-offset-2",
    "forced-colors:focus-visible:outline-[CanvasText]",
    state === "selected"
      ? "bg-selection text-selection-foreground focus-visible:outline-selection-foreground forced-color-adjust-none forced-colors:bg-[Highlight] forced-colors:text-[HighlightText] forced-colors:focus-visible:outline-[HighlightText]"
      : "focus-visible:outline-ring focus-visible:bg-accent",
    state === "open" && "bg-sidebar-accent forced-colors:outline-solid forced-colors:outline-1 forced-colors:-outline-offset-1",
  ]
    .filter(Boolean)
    .join(" ");

/** Rows and their buttons grow on touch screens to reach 24px targets and more. */
export const ROW_HEIGHT = "min-h-[1.7rem] pointer-coarse:min-h-10";

export const EntryIcon = (h: H, entry: Entry, selected: boolean) =>
  Icon(
    h,
    iconOf(entry),
    `size-4 ${selected ? "" : entry._tag === "Folder" ? "text-primary" : "text-muted-foreground"}`
  );

const ROBOTS_TITLE = {
  allow: "Open to crawlers",
  inherited: "Open to crawlers through a parent folder",
} as const;

const RobotsMark = (h: H, entry: Entry) =>
  entry.robots === "deny"
    ? null
    : h.span
        .class("inline-flex", entry.robots === "allow" ? "" : "opacity-40")
        .attrs({ title: ROBOTS_TITLE[entry.robots], "aria-label": ROBOTS_TITLE[entry.robots], role: "img" })
        .children(Icon(h, "globe", "size-3"));

export const EntryLabel = (h: H, entry: Entry, selected: boolean) => {
  const share = entry._tag === "Folder" ? entry.share : null;
  const dim = selected ? "opacity-80" : "text-muted-foreground";
  return h.span.class("flex min-w-0 items-center gap-1.5").children(
    EntryIcon(h, entry, selected),
    share
      ? h.span.class("flex min-w-0 items-baseline gap-1.5").children(
          h.span.class("max-w-full shrink-0 truncate font-medium").attrs({ title: shownName(share.title) }).children(h.bdi(shownName(share.title))),
          h.span.class("min-w-0 truncate text-xs", dim).attrs({ title: shownName(entry.name) }).children(h.bdi(shownName(entry.name)))
        )
      : h.span.class("min-w-0 truncate").attrs({ title: shownName(entry.name) }).children(h.bdi(shownName(entry.name))),
    share &&
      h.span
        .class(
          "shrink-0 rounded-sm px-1 text-[0.75rem] font-semibold uppercase leading-[1.4] tracking-wide",
          selected ? "bg-selection-foreground/20" : "bg-accent text-primary"
        )
        .children("Share"),
    share &&
      !share.metaValid &&
      h.span
        .class("inline-flex", selected ? "" : "text-warning")
        .attrs({ title: "_meta.json is missing fields or is not JSON", role: "img", "aria-label": "Broken share metadata" })
        .children(Icon(h, "warning", "size-3.5")),
    RobotsMark(h, entry),
    entry.key === JUNK_PREFIX && h.span.class("min-w-0 shrink-[100] truncate text-xs", dim).children(JUNK_NOTE)
  );
};

export const sizeText = (entry: Entry) =>
  entry._tag === "Folder" ? (entry.files === 0 ? "--" : formatSize(entry.bytes)) : formatSize(entry.size);

export const dateText = (entry: Entry, now: Date) => (entry.modified === null ? "--" : formatDate(entry.modified, now));

export const expiryTitle = (entry: Entry, now: Date) =>
  entry._tag === "File" && isJunk(entry.key)
    ? `Expires ${formatDate(junkExpiry(entry.modified).toISOString(), now)} (may lag up to a day)`
    : undefined;

const ACTION =
  "inline-flex size-5 items-center justify-center rounded-sm hover:bg-foreground/10 disabled:opacity-30 pointer-coarse:size-9";

/** A handler with no message: the element becomes the innermost target, so the row's handler skips the event. */
export const ignore = () => undefined;

const ACTIONS_SHOWN = {
  always: "flex",
  hover: "flex opacity-0 group-hover:opacity-100 pointer-coarse:opacity-100",
  // takes no width until hover, so narrow columns keep it for the name
  collapsed: "hidden group-hover:flex pointer-coarse:flex",
} as const;

/**
 * Copy URL, Quick Look and open in a new tab. Pointer only (tabindex -1, hidden from screen readers):
 * the keyboard has Cmd+C, Space and Enter. Always shown on touch screens, which have no hover.
 */
export const RowActions = (h: H, entry: Entry, shown: keyof typeof ACTIONS_SHOWN) =>
  h.span
    .class("shrink-0 items-center gap-0.5 pointer-coarse:gap-1", ACTIONS_SHOWN[shown])
    .attrs({ "aria-hidden": "true" })
    .children(
      h.button
        .class(ACTION)
        .attrs({ type: "button", tabindex: "-1", title: "Copy URL", "aria-label": `Copy URL of ${entry.name}` })
        .disabled(entry.url === null)
        .on("click", BrowserMessage.ClickedCopyUrl({ key: entry.key }))
        .on("dblclick", ignore)
        .children(Icon(h, "copy", "size-3.5")),
      h.button
        .class(ACTION)
        .attrs({ type: "button", tabindex: "-1", title: "Quick Look", "aria-label": `Quick Look ${entry.name}` })
        .on("click", BrowserMessage.ClickedQuickLook({ key: entry.key }))
        .on("dblclick", ignore)
        .children(Icon(h, "eye", "size-3.5")),
      entry.url === null
        ? h.button
            .class(ACTION)
            .attrs({ type: "button", tabindex: "-1", "aria-label": "No public URL" })
            .disabled(true)
            .children(Icon(h, "external", "size-3.5"))
        : h.a
            .class(ACTION)
            .attrs({
              href: entry.url,
              target: "_blank",
              rel: "noopener noreferrer",
              tabindex: "-1",
              title: "Open in new tab",
              "aria-label": `Open ${entry.name} in a new tab`,
            })
            .on("dblclick", ignore)
            .children(Icon(h, "external", "size-3.5"))
    );
