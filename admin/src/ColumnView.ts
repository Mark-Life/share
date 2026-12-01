import type { Entry } from "../../src/api/schema.ts";
import { EntryLabel } from "./EntryParts.ts";
import { Icon } from "./icons.ts";
import { BrowserMessage, keyMessage, RowRef, ViewRef, type BrowserModel, type H } from "./model.ts";
import { PreviewPane } from "./Preview.ts";
import { columnChain, findEntry, isFolderKey, sortEntries, type Lookup } from "./tree.ts";

const nameOfPrefix = (prefix: string) => (prefix === "" ? "share" : (prefix.slice(0, -1).split("/").at(-1) ?? ""));

const Item = (h: H, entry: Entry, state: "selected" | "open" | "none") =>
  h.div
    .key(entry.key)
    .ref(RowRef.at(entry.key))
    .class(
      "group mx-1 flex h-[22px] cursor-default items-center gap-1 rounded-sm px-1.5 outline-none select-none",
      state === "selected" && "bg-selection text-selection-foreground",
      state === "open" && "bg-sidebar-accent",
      state === "none" && "focus-visible:bg-accent"
    )
    .attrs({
      role: "option",
      tabindex: state === "selected" ? "0" : "-1",
      "aria-selected": String(state === "selected"),
      "aria-label": `${entry.name}${entry._tag === "Folder" ? (entry.share ? ", share" : ", folder") : ""}`,
    })
    .on("click", BrowserMessage.ClickedRow({ key: entry.key }))
    .on("dblclick", BrowserMessage.DoubleClickedRow({ key: entry.key }))
    .children(
      h.span.class("min-w-0 flex-1").children(EntryLabel(h, entry, state === "selected")),
      entry._tag === "Folder" && Icon(h, "chevron", `size-3 ${state === "selected" ? "" : "text-muted-foreground"}`)
    );

const Column = (h: H, { prefix, entries, active, selected }: { prefix: string; entries: readonly Entry[] | null; active: string | null; selected: string | null }) =>
  h.div
    .key(`column:${prefix}`)
    .class("h-full w-[220px] shrink-0 overflow-y-auto border-r py-1")
    .attrs({ role: "listbox", "aria-label": nameOfPrefix(prefix), "aria-describedby": "keyboard-help" })
    .children(
      entries === null
        ? h.p.class("px-3 py-1 text-muted-foreground italic").children("Loading...")
        : entries.length === 0
          ? h.p.class("px-3 py-1 text-muted-foreground").children("Empty")
          : entries.map((entry) =>
              h.lazy(Item, entry, entry.key === selected ? "selected" : entry.key === active ? "open" : "none")
            )
    );

/** Finder column view: one listbox per folder from the path down to the selection, then a preview. */
export const ColumnView = (
  h: H,
  { model, lookup, now }: { model: BrowserModel; lookup: Lookup; now: Date }
) => {
  const chain = columnChain(model.path, model.selected);
  const selectedEntry = model.selected === null ? undefined : findEntry(lookup, model.selected);
  return h.div
    .ref(ViewRef)
    .class("flex h-full min-w-max outline-none")
    .attrs({ tabindex: model.selected === null ? "0" : "-1", "aria-label": "Columns" })
    .on("keydown", keyMessage(model.typeahead.typed !== ""), { preventDefault: true })
    .children(
      chain.map((prefix, i) => {
        const loaded = lookup(prefix);
        return Column(h, {
          prefix,
          entries: loaded._tag === "Loaded" ? sortEntries(loaded.listing.entries, model.sort) : null,
          active: chain[i + 1] ?? null,
          selected: model.selected,
        });
      }),
      selectedEntry && !isFolderKey(selectedEntry.key) && PreviewPane(h, { entry: selectedEntry, now })
    );
};
