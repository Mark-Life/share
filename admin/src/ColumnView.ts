import { nameOf } from "../../src/api/paths.ts";
import type { Entry } from "../../src/api/schema.ts";
import { EntryLabel, RowActions } from "./EntryParts.ts";
import { Icon } from "./icons.ts";
import { BrowserMessage, keyMessage, RowRef, ViewRef, type BrowserModel, type H } from "./model.ts";
import { PreviewPane } from "./Preview.ts";
import { columnChain, findEntry, isFolderKey, sortEntries, type Loaded, type Lookup, type Sort } from "./tree.ts";

type ItemState = "selected" | "open" | "none";

const Item = (h: H, entry: Entry, state: ItemState) =>
  h.div
    .key(entry.key)
    .ref(RowRef.at(entry.key))
    .class(
      "group mx-1 flex h-[22px] cursor-default items-center gap-1 rounded-sm px-1.5 outline-none select-none",
      state === "selected" && "bg-selection text-selection-foreground",
      state === "open" && "bg-sidebar-accent",
      state === "none" && "focus-visible:bg-accent"
    )
    .attrs({ role: "option", tabindex: state === "selected" ? "0" : "-1", "aria-selected": String(state === "selected") })
    .on("click", BrowserMessage.ClickedRow({ key: entry.key }))
    .on("dblclick", BrowserMessage.DoubleClickedRow({ key: entry.key }))
    .children(
      h.span.class("min-w-0 flex-1").children(EntryLabel(h, entry, state === "selected")),
      entry._tag === "Folder" && !entry.share && h.span.class("sr-only").children(", folder"),
      state === "open" && h.span.class("sr-only").children(", open"),
      RowActions(h, entry, state === "selected"),
      entry._tag === "Folder" && Icon(h, "chevron", `size-3 ${state === "selected" ? "" : "text-muted-foreground"}`)
    );

const Note = (h: H, text: string, italic: boolean) =>
  h.p.class("px-3 py-1 text-muted-foreground", italic && "italic").children(text);

const Column = (
  h: H,
  { prefix, loaded, sort, active, selected }: { prefix: string; loaded: Loaded; sort: Sort; active: string | null; selected: string | null }
) => {
  const entries = loaded._tag === "Loaded" ? sortEntries(loaded.listing.entries, sort) : [];
  return h.div
    .key(`column:${prefix}`)
    .class("h-full w-[220px] shrink-0 overflow-y-auto border-r py-1")
    .attrs({ role: "listbox", "aria-label": prefix === "" ? "share" : nameOf(prefix), "aria-describedby": "keyboard-help" })
    .children(
      loaded._tag === "Loading"
        ? Note(h, "Loading...", true)
        : loaded._tag === "Failed"
          ? Note(h, "Could not load this folder", false)
          : entries.length === 0
            ? Note(h, "Empty", false)
            : entries.map((entry) =>
                h.lazy(Item, entry, entry.key === selected ? "selected" : entry.key === active ? "open" : "none")
              )
    );
};

/** Finder column view: one listbox per folder from the path down to the selection, then a preview. */
export const ColumnView = (h: H, { model, lookup, now }: { model: BrowserModel; lookup: Lookup; now: Date }) => {
  const chain = columnChain(model.path, model.selected);
  const selectedEntry = model.selected === null ? undefined : findEntry(lookup, model.selected);
  return h.div
    .ref(ViewRef)
    .class("flex h-full min-w-max outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset")
    // the view is the tab stop whenever no selected item is on screen to hold it
    .attrs({ tabindex: selectedEntry === undefined ? "0" : "-1", "aria-label": "Columns" })
    .on("keydown", keyMessage(model.typeahead.typed !== ""), { preventDefault: true })
    .children(
      chain.map((prefix, i) =>
        Column(h, { prefix, loaded: lookup(prefix), sort: model.sort, active: chain[i + 1] ?? null, selected: model.selected })
      ),
      selectedEntry &&
        !isFolderKey(selectedEntry.key) &&
        PreviewPane(h, { entry: selectedEntry, now, typing: model.typeahead.typed !== "" })
    );
};
