import type { Entry } from "../../src/api/schema.ts";
import { dateText, EntryLabel, expiryTitle, kindText, RowActions, sizeText } from "./EntryParts.ts";
import { Icon } from "./icons.ts";
import { BrowserMessage, keyMessage, RowRef, ViewRef, type BrowserModel, type H } from "./model.ts";
import type { Row, SortKey } from "./tree.ts";

const COLUMNS = "grid grid-cols-[minmax(12rem,1fr)_6rem_13rem_9rem]";
const HEADERS: ReadonlyArray<readonly [SortKey, string, string]> = [
  ["name", "Name", "pl-7"],
  ["size", "Size", "justify-end"],
  ["modified", "Date Modified", ""],
  ["kind", "Kind", ""],
];

const Header = (h: H, model: BrowserModel) =>
  h.div
    .class(COLUMNS, "sticky top-0 z-10 h-6 border-b bg-background text-xs text-muted-foreground")
    .attrs({ role: "row", "aria-rowindex": "1" })
    .children(
      HEADERS.map(([by, label, align]) => {
        const active = model.sort.by === by;
        return h.div
          .key(by)
          .class("flex items-stretch border-r last:border-r-0")
          .attrs({
            role: "columnheader",
            "aria-sort": active ? (model.sort.dir === "asc" ? "ascending" : "descending") : "none",
          })
          .children(
            h.button
              .class("flex flex-1 items-center gap-1 px-2 hover:bg-muted", align, active && "font-semibold text-foreground")
              .attrs({ type: "button", tabindex: "-1" })
              .on("click", BrowserMessage.ClickedSortHeader({ by }))
              .children(
                label,
                active &&
                  Icon(h, "chevron", `size-3 ${model.sort.dir === "asc" ? "-rotate-90" : "rotate-90"}`)
              )
          );
      })
    );

const Disclosure = (h: H, entry: Entry, expanded: boolean) =>
  entry._tag === "Folder"
    ? h.span
        .class("inline-flex size-4 shrink-0 items-center justify-center rounded-sm hover:bg-foreground/10")
        .attrs({ "aria-hidden": "true" })
        .on("click", BrowserMessage.ClickedDisclosure({ key: entry.key }))
        .children(Icon(h, "chevron", `size-3 transition-transform ${expanded ? "rotate-90" : ""}`))
    : h.span.class("size-4 shrink-0");

const indent = (level: number) => ({ paddingLeft: `${(level - 1) * 16 + 4}px` });

/** Built again only when one of its arguments changes (`h.lazy`), so moving the selection re-renders two rows. */
const EntryRow = (
  h: H,
  entry: Entry,
  level: number,
  posinset: number,
  setsize: number,
  expanded: boolean,
  selected: boolean,
  index: number,
  indexedAt: string
) => {
  const now = new Date(indexedAt);
  const row = { level, posinset, setsize, expanded };
  const title = expiryTitle(entry, now);
  return h.div
    .key(entry.key)
    .ref(RowRef.at(entry.key))
    .class(
      COLUMNS,
      "group h-[22px] cursor-default items-center outline-none select-none",
      selected
        ? "bg-selection text-selection-foreground focus:ring-0"
        : index % 2 === 1
          ? "bg-stripe"
          : "",
      !selected && "focus-visible:bg-accent"
    )
    .attrs({
      role: "row",
      tabindex: selected ? "0" : "-1",
      "aria-level": String(row.level),
      "aria-posinset": String(row.posinset),
      "aria-setsize": String(row.setsize),
      "aria-rowindex": String(index + 2),
      ...(selected ? { "aria-selected": "true" } : {}),
      ...(entry._tag === "Folder" ? { "aria-expanded": String(row.expanded) } : {}),
    })
    .on("click", BrowserMessage.ClickedRow({ key: entry.key }))
    .on("dblclick", BrowserMessage.DoubleClickedRow({ key: entry.key }))
    .children(
      h.div
        .class("flex min-w-0 items-center gap-1 pr-2")
        .style(indent(row.level))
        .attrs({ role: "gridcell" })
        .children(
          Disclosure(h, entry, row.expanded),
          h.span.class("min-w-0 flex-1").children(EntryLabel(h, entry, selected)),
          RowActions(h, entry, selected)
        ),
      h.div.class("truncate px-2 text-right tabular-nums", !selected && "text-muted-foreground").attrs({ role: "gridcell" }).children(sizeText(entry)),
      h.div
        .class("truncate px-2", !selected && "text-muted-foreground")
        .attrs({ role: "gridcell", ...(title === undefined ? {} : { title }) })
        .children(dateText(entry, now)),
      h.div.class("truncate px-2", !selected && "text-muted-foreground").attrs({ role: "gridcell" }).children(kindText(entry))
    );
};

const StatusRow = (h: H, row: Extract<Row, { _tag: "Status" }>, index: number) =>
  h.div
    .key(`status:${row.parent}`)
    .class(COLUMNS, "h-[22px] items-center text-muted-foreground italic")
    .attrs({ role: "row", "aria-rowindex": String(index + 2), "aria-level": String(row.level) })
    .children(
      h.div
        .class("px-2")
        .style(indent(row.level + 1))
        .attrs({ role: "gridcell" })
        .children(row.status === "loading" ? "Loading..." : "Could not load this folder")
    );

/** Finder list view: a treegrid whose folders expand inline. */
export const ListView = (
  h: H,
  { model, rows, indexedAt, label }: { model: BrowserModel; rows: readonly Row[]; indexedAt: string; label: string }
) =>
  h.div
    .ref(ViewRef)
    .class("min-h-full min-w-[36rem] outline-none")
    .attrs({
      role: "treegrid",
      "aria-label": label,
      "aria-rowcount": String(rows.length + 1),
      "aria-multiselectable": "false",
      "aria-describedby": "keyboard-help",
      tabindex: model.selected === null ? "0" : "-1",
    })
    .on("keydown", keyMessage(model.typeahead.typed !== ""), { preventDefault: true })
    .children(
      Header(h, model),
      rows.map((row, index) =>
        row._tag === "Entry"
          ? h.lazy(
              EntryRow,
              row.entry,
              row.level,
              row.posinset,
              row.setsize,
              row.expanded,
              row.entry.key === model.selected,
              index,
              indexedAt
            )
          : StatusRow(h, row, index)
      ),
      rows.length === 0 && h.div.class("p-6 text-center text-muted-foreground").children("This folder is empty")
    );
