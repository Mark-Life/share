import { Command, Component, Subscription } from "@effect/ui";
import { Html, HtmlCommand } from "@effect/ui/html";
import { ToastProvider } from "@effect/ui-kit/Toast";
import * as Typeahead from "@effect/ui-kit/Typeahead";
import { Effect, Option, Schema, Stream } from "effect";
import { AsyncResult } from "effect/reactivity";
import { parentOf } from "../../src/api/paths.ts";
import type { Entry } from "../../src/api/schema.ts";
import { BannerBar, KeyboardHelp, Sidebar, StatusBar, Toolbar, type Banner } from "./Chrome.ts";
import { ListDir, RefreshListings } from "./client.ts";
import { ColumnView } from "./ColumnView.ts";
import { ListView } from "./ListView.ts";
import {
  BrowserMessage,
  BrowserModel,
  errorOf,
  lookupIn,
  RowRef,
  ViewRef,
  type Dirs,
  type Shortcut,
} from "./model.ts";
import { QuickLook } from "./Preview.ts";
import {
  ancestorsOf,
  decodeHash,
  encodeHash,
  entryRows,
  findEntry,
  isFolderKey,
  labelOf,
  neededPrefixes,
  nextFocus,
  sortEntries,
  visibleRows,
  type Lookup,
  type Move,
  type SortKey,
} from "./tree.ts";

const CopyText = Command.make(
  "admin/CopyText",
  { args: { text: Schema.String, preferSelection: Schema.Boolean } },
  ({ text, preferSelection }) =>
    Effect.tryPromise(() => {
      // Cmd+C over selected text copies that text, as the browser would
      const selection = preferSelection ? (window.getSelection()?.toString() ?? "") : "";
      return navigator.clipboard.writeText(selection === "" ? text : selection);
    }).pipe(
      Effect.match({
        onSuccess: () => BrowserMessage.CompletedCopy({ copied: true }),
        onFailure: () => BrowserMessage.CompletedCopy({ copied: false }),
      })
    )
);

/** `noopener`: shares are same-origin, so the opened page must not reach this one through `window.opener`. */
const OpenTab = Command.make("admin/OpenTab", { args: { url: Schema.String } }, ({ url }) =>
  Effect.sync(() => void window.open(url, "_blank", "noopener,noreferrer"))
);

const titleOf = (path: string) => (path === "" ? "share" : `${path.slice(0, -1)} - share`);

const SetTitle = Command.make("admin/SetTitle", { args: { path: Schema.String } }, ({ path }) =>
  Effect.sync(() => void (document.title = titleOf(path)))
);

/** The title is set after `pushState`, so each history entry keeps its own folder name. */
const WriteHash = Command.make(
  "admin/WriteHash",
  { args: { hash: Schema.String, push: Schema.Boolean, path: Schema.String } },
  ({ hash, push, path }) =>
    Effect.sync(() => {
      if (location.hash !== hash) {
        if (push) history.pushState(null, "", hash);
        else history.replaceState(null, "", hash);
      }
      document.title = titleOf(path);
    })
);

const Reload = Command.make("admin/Reload", {}, () => Effect.sync(() => location.reload()));

const silent = () => Component.noop;

const focusRow = (key: string) => [
  HtmlCommand.focus(RowRef.at(key), silent, { preventScroll: true }),
  HtmlCommand.scrollIntoView(RowRef.at(key), silent, { block: "nearest" }),
];

const hashChanges = Subscription.make(
  "admin/hash",
  Stream.merge(Stream.fromEventListener(window, "hashchange"), Stream.fromEventListener(window, "popstate")).pipe(
    Stream.map(() => BrowserMessage.ChangedHash({ hash: location.hash }))
  )
);

const MOVES: Partial<Record<Shortcut, Move>> = {
  up: "up",
  down: "down",
  home: "home",
  end: "end",
  pageUp: "pageUp",
  pageDown: "pageDown",
};

/** Sizes and dates read best largest and newest first, as in Finder. */
const firstDir = (by: SortKey) => (by === "size" || by === "modified" ? "desc" : "asc");

const activeColumn = (model: BrowserModel) =>
  model.selected !== null && model.selected.startsWith(model.path) && model.selected !== model.path
    ? parentOf(model.selected)
    : model.path;

const sortedIn = (lookup: Lookup, prefix: string, model: BrowserModel) => {
  const loaded = lookup(prefix);
  return loaded._tag === "Loaded" ? sortEntries(loaded.listing.entries, model.sort) : [];
};

const navigable = (model: BrowserModel, lookup: Lookup): readonly Entry[] =>
  model.view === "list"
    ? entryRows(visibleRows({ root: model.path, lookup, expanded: new Set(model.expanded), sort: model.sort })).map(
        (row) => row.entry
      )
    : sortedIn(lookup, activeColumn(model), model);

const expansionFor = (path: string, selected: string | null) =>
  selected === null ? [] : ancestorsOf(selected).filter((prefix) => prefix.length > path.length && prefix.startsWith(path));

const bannerOf = (dirs: Dirs, path: string): Banner | null => {
  const unreachable = dirs.some(({ result }) => Option.exists(AsyncResult.error(result), (e) => e._tag === "Unreachable"));
  if (unreachable) return "session";
  return Option.isSome(errorOf(dirs, path)) ? "notFound" : null;
};

const BrowserDef = Html.component({
  name: "Browser",
  props: Schema.Struct({ initialHash: Schema.String }),
  model: BrowserModel,
  message: BrowserMessage,
  queries: {
    dirs: { queryMany: ListDir, args: ({ model }) => neededPrefixes(model).map((prefix) => ({ prefix })) },
  },
});

const browserView = BrowserDef.view((h, model) => {
  const dirs = h.queries.dirs;
  const lookup = lookupIn(dirs);
  const current = lookup(model.path);
  const listing = current._tag === "Loaded" ? current.listing : null;
  const root = lookup("");
  const banner = bannerOf(dirs, model.path);
  const now = new Date(listing?.indexedAt ?? 0);
  const selected = model.selected === null ? undefined : findEntry(lookup, model.selected);
  const label = listing?.folder?.name ?? "share";
  return h.div.class("flex h-full flex-col").children(
    Toolbar(h, {
      model,
      email: root._tag === "Loaded" ? root.listing.email : null,
    }),
    banner && BannerBar(h, banner),
    h.div.class("flex min-h-0 flex-1").children(
      Sidebar(h, { root: root._tag === "Loaded" ? root.listing : null, path: model.path }),
      h.main.class("min-w-0 flex-1 overflow-auto").children(
        model.view === "list"
          ? ListView(h, {
              model,
              rows: visibleRows({ root: model.path, lookup, expanded: new Set(model.expanded), sort: model.sort }),
              root: current._tag,
              indexedAt: listing?.indexedAt ?? "",
              label,
            })
          : ColumnView(h, { model, lookup, now })
      )
    ),
    StatusBar(h, { listing, failed: current._tag === "Failed", selected }),
    KeyboardHelp(h),
    QuickLook(h, {
      entry: selected,
      open: model.quickLook,
      typing: model.typeahead.typed !== "",
      failed: selected !== undefined && model.failedPreviews.includes(selected.key),
    })
  );
});

export const Browser = BrowserDef.make({
  init: ($) => {
    const { path, view, sort } = decodeHash($.props.initialHash);
    // the file view takes focus at once, so the keyboard works without a click
    return $.set({
      path,
      view,
      sort,
      expanded: [],
      selected: null,
      quickLook: false,
      typeahead: Typeahead.initial,
      failedPreviews: [],
    }).run(HtmlCommand.focus(ViewRef, silent), SetTitle.make({ path }).pipe(Command.asNoop));
  },
  update: ($, message) => {
    const lookup = lookupIn($.queries.dirs);
    const model = $.model;

    const syncHash = (next: BrowserModel, push: boolean) =>
      WriteHash.make({ hash: encodeHash(next), push, path: next.path }).pipe(Command.asNoop);

    const select = (key: string | null) =>
      key === null || key === model.selected
        ? $.evolve({ selected: key })
        : $.evolve({ selected: key }).run(...(model.quickLook ? [] : focusRow(key)));

    /** A row can take focus only once its folder is loaded; until then the view holds it, so keys keep working. */
    const navigate = (path: string, selected: string | null = null) => {
      const next = { ...model, path, selected, expanded: [], quickLook: false };
      const rowShown = selected !== null && lookup(path)._tag === "Loaded";
      return $.evolve({ path, selected, expanded: [], quickLook: false }).run(
        syncHash(next, true),
        ...(rowShown ? focusRow(selected) : [HtmlCommand.focus(ViewRef, silent, { preventScroll: true })])
      );
    };

    const toast = (title: string, type: "success" | "error") => ({
      _tag: "RequestedAdd" as const,
      toast: { id: "copy", title, type, priority: type === "error" ? ("high" as const) : ("low" as const) },
    });

    const open = (key: string) => {
      const entry = findEntry(lookup, key);
      if (!entry) return $.model;
      if (entry._tag === "Folder" && !entry.share) return navigate(entry.key);
      return entry.url === null
        ? entry._tag === "Folder"
          ? navigate(entry.key)
          : $.model
        : $.run(OpenTab.make({ url: entry.url }).pipe(Command.asNoop));
    };

    /** Cmd+Down enters any folder, a share too; Enter opens a share's public page. */
    const enter = (key: string) => {
      const entry = findEntry(lookup, key);
      return entry?._tag === "Folder" ? navigate(entry.key) : open(key);
    };

    const copy = (key: string | null, preferSelection: boolean) => {
      const entry = key === null ? undefined : findEntry(lookup, key);
      if (!entry) return $.model;
      return entry.url === null
        ? $.send(ToastProvider, toast("This item has no public URL", "error"))
        : $.run(CopyText.make({ text: new URL(entry.url, location.origin).href, preferSelection }));
    };

    /** Collapsing a folder that holds the selection selects the folder, as in Finder. */
    const toggleExpanded = (key: string) => {
      if (!model.expanded.includes(key)) return $.evolve({ expanded: [...model.expanded, key] });
      const expanded = model.expanded.filter((k) => !k.startsWith(key));
      const hidden = model.selected !== null && model.selected !== key && model.selected.startsWith(key);
      return hidden ? select(key).evolve({ expanded }) : $.evolve({ expanded });
    };

    const focusCurrent = () =>
      model.selected === null ? [HtmlCommand.focus(ViewRef, silent, { preventScroll: true })] : focusRow(model.selected);

    /** The list view expands the folders down to the selection, so the selected row stays on screen. */
    const viewChange = (view: BrowserModel["view"]) =>
      view === "list" ? { view, expanded: [...new Set([...model.expanded, ...expansionFor(model.path, model.selected)])] } : { view };

    const setView = (view: BrowserModel["view"]) =>
      view === model.view
        ? $.model
        : $.evolve(viewChange(view)).run(syncHash({ ...model, view }, false), ...focusCurrent());

    const closeQuickLook = () => $.evolve({ quickLook: false }).run(...focusCurrent());

    const right = () => {
      const key = model.selected;
      const entry = key === null ? undefined : findEntry(lookup, key);
      if (!entry || entry._tag !== "Folder") return $.model;
      if (model.view === "list" && !model.expanded.includes(entry.key)) return toggleExpanded(entry.key);
      const first = sortedIn(lookup, entry.key, model)[0];
      return first ? select(first.key) : $.model;
    };

    const left = () => {
      const key = model.selected;
      if (key === null) return $.model;
      if (model.view === "list" && isFolderKey(key) && model.expanded.includes(key)) return toggleExpanded(key);
      const parent = parentOf(key);
      return parent.length > model.path.length && parent.startsWith(model.path) ? select(parent) : $.model;
    };

    const setSort = (sort: BrowserModel["sort"]) => $.evolve({ sort }).run(syncHash({ ...model, sort }, false));

    const shortcut = (name: Shortcut) => {
      const move = MOVES[name];
      if (move) {
        const keys = navigable(model, lookup).map((e) => e.key);
        return select(nextFocus(keys, model.selected, move));
      }
      switch (name) {
        case "right":
          return right();
        case "left":
          return left();
        case "open":
          return model.selected === null ? $.model : open(model.selected);
        case "enter":
          return model.selected === null ? $.model : enter(model.selected);
        case "parent":
          return model.path === "" ? $.model : navigate(parentOf(model.path), model.path);
        case "copy":
          return copy(model.selected, true);
        case "quickLook":
          if (model.quickLook) return closeQuickLook();
          return model.selected === null ? $.model : $.evolve({ quickLook: true });
        case "escape":
          return model.quickLook ? closeQuickLook() : $.evolve({ selected: null });
        case "viewList":
          return setView("list");
        case "viewColumns":
          return setView("columns");
        default:
          return $.model;
      }
    };

    return BrowserMessage.match(message, {
      ChangedHash: ({ hash }) => {
        const { path, view, sort } = decodeHash(hash);
        // the focused row may unmount, so focus moves to what the new location shows
        if (path !== model.path)
          return $.evolve({ path, view, sort, selected: null, expanded: [], quickLook: false }).run(
            HtmlCommand.focus(ViewRef, silent, { preventScroll: true }),
            SetTitle.make({ path }).pipe(Command.asNoop)
          );
        if (view !== model.view) return $.evolve({ ...viewChange(view), sort }).run(...focusCurrent());
        return $.evolve({ sort });
      },
      ClickedRow: ({ key }) => select(key),
      DoubleClickedRow: ({ key }) => open(key),
      ClickedDisclosure: ({ key }) => toggleExpanded(key),
      ClickedSortHeader: ({ by }) =>
        setSort({ by, dir: by === model.sort.by ? (model.sort.dir === "asc" ? "desc" : "asc") : firstDir(by) }),
      ChoseSortKey: ({ by }) => (by === model.sort.by ? $.model : setSort({ by, dir: firstDir(by) })),
      ClickedViewButton: ({ view }) => setView(view),
      ClickedPathLink: ({ prefix }) => navigate(prefix),
      ClickedRefresh: () => $.evolve({ failedPreviews: [] }).run(RefreshListings.make().pipe(Command.asNoop)),
      ClickedReload: () => $.run(Reload.make().pipe(Command.asNoop)),
      ClickedCopyUrl: ({ key }) => copy(key, false),
      ClickedQuickLook: ({ key }) => $.evolve({ selected: key, quickLook: true }),
      PressedShortcut: ({ shortcut: name }) => shortcut(name),
      TypedCharacter: ({ char }) => {
        const entries = navigable(model, lookup);
        const from = model.selected === null ? -1 : entries.findIndex((e) => e.key === model.selected);
        const step = Typeahead.step(
          model.typeahead,
          char,
          entries.map((e) => ({ label: labelOf(e) })),
          from
        );
        const hit = entries[step.index];
        const reset = Typeahead.waitReset(() => BrowserMessage.ElapsedTypeahead());
        return hit
          ? select(hit.key).evolve({ typeahead: step.state }).run(reset)
          : $.evolve({ typeahead: step.state }).run(reset);
      },
      ElapsedTypeahead: () => $.evolve({ typeahead: Typeahead.reset(model.typeahead) }),
      // also after a close the model asked for: the dialog puts focus back on the row it opened from
      ClosedQuickLook: () => closeQuickLook(),
      CompletedCopy: ({ copied }) =>
        $.send(ToastProvider, copied ? toast("URL copied", "success") : toast("Could not copy to the clipboard", "error")),
      FailedPreview: ({ key }) =>
        model.failedPreviews.includes(key) ? $.model : $.evolve({ failedPreviews: [...model.failedPreviews, key] }),
    });
  },
  subscriptions: () => [hashChanges],
  view: browserView,
});
