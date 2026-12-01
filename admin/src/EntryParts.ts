import type { Entry } from "../../src/api/schema.ts";
import { formatDate, formatSize, isJunk, JUNK_NOTE, junkExpiry, kindOf, previewKind, shownName } from "./format.ts";
import { Icon, type IconName } from "./icons.ts";
import { BrowserMessage, type H } from "./model.ts";

const iconOf = (entry: Entry): IconName => {
  if (entry._tag === "Folder") return entry.share ? "share" : entry.key === "junk/" ? "trash" : "folder";
  const kind = previewKind(entry);
  return kind === "image" ? "image" : kind === "video" ? "video" : "file";
};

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

/** Name, share badge and title, robots and junk marks. Names render as text only, isolated for bidi. */
export const EntryLabel = (h: H, entry: Entry, selected: boolean) => {
  const share = entry._tag === "Folder" ? entry.share : null;
  const dim = selected ? "opacity-80" : "text-muted-foreground";
  return h.span.class("flex min-w-0 items-center gap-1.5").children(
    EntryIcon(h, entry, selected),
    share
      ? h.span.class("flex min-w-0 items-baseline gap-1.5").children(
          h.span.class("truncate font-medium").children(h.bdi(shownName(share.title))),
          h.span.class("truncate text-xs", dim).children(h.bdi(shownName(entry.name)))
        )
      : h.span.class("truncate").children(h.bdi(shownName(entry.name))),
    share &&
      h.span
        .class(
          "shrink-0 rounded-sm px-1 text-[10px] font-semibold uppercase leading-[14px] tracking-wide",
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
    entry.key === "junk/" && h.span.class("truncate text-xs", dim).children(JUNK_NOTE)
  );
};

export const sizeText = (entry: Entry) =>
  entry._tag === "Folder" ? (entry.files === 0 ? "--" : formatSize(entry.bytes)) : formatSize(entry.size);

export const dateText = (entry: Entry, now: Date) => (entry.modified === null ? "--" : formatDate(entry.modified, now));

/** Tooltip for `junk/` files: when the lifecycle rule deletes them. */
export const expiryTitle = (entry: Entry, now: Date) =>
  entry._tag === "File" && isJunk(entry.key)
    ? `Expires ${formatDate(junkExpiry(entry.modified).toISOString(), now)} (may lag up to a day)`
    : undefined;

export const kindText = kindOf;

const ACTION = "inline-flex size-5 items-center justify-center rounded-sm hover:bg-foreground/10 disabled:opacity-30";

/** A handler with no message: the element becomes the innermost target, so the row's handler skips the event. */
export const ignore = () => undefined;

/**
 * Copy URL, Quick Look and open in a new tab. Pointer only (tabindex -1, hidden from screen readers):
 * the keyboard has Cmd+C, Space and Enter. Always shown on touch screens, which have no hover.
 */
export const RowActions = (h: H, entry: Entry, visible: boolean) =>
  h.span
    .class("flex shrink-0 items-center gap-0.5", visible ? "" : "opacity-0 group-hover:opacity-100 pointer-coarse:opacity-100")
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
