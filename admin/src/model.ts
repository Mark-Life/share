import { UiSchema } from "@effect/ui";
import type { Component } from "@effect/ui";
import { Html } from "@effect/ui/html";
import * as Typeahead from "@effect/ui-kit/Typeahead";
import { Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import type { ListDir } from "./client.ts";
import { SORT_KEYS, type Loaded } from "./tree.ts";

const SortKeySchema = Schema.Literals(SORT_KEYS);
const ViewSchema = Schema.Literals(["list", "columns"]);

/** Keys the browser handles, after modifiers are read. Typed characters go to typeahead instead. */
export const Shortcut = Schema.Literals([
  "up",
  "down",
  "home",
  "end",
  "pageUp",
  "pageDown",
  "right",
  "left",
  "open",
  "parent",
  "copy",
  "quickLook",
  "escape",
  "viewList",
  "viewColumns",
]);
export type Shortcut = typeof Shortcut.Type;

export const BrowserModel = Schema.Struct({
  /** Current folder, mirrored in the URL hash. */
  path: Schema.String,
  view: ViewSchema,
  sort: Schema.Struct({ by: SortKeySchema, dir: Schema.Literals(["asc", "desc"]) }),
  expanded: Schema.Array(Schema.String),
  selected: Schema.NullOr(Schema.String),
  quickLook: Schema.Boolean,
  typeahead: Typeahead.State,
});
export interface BrowserModel extends Schema.Schema.Type<typeof BrowserModel> {}

export const BrowserMessage = UiSchema.TaggedEnum({
  ChangedHash: { hash: Schema.String },
  ClickedRow: { key: Schema.String },
  DoubleClickedRow: { key: Schema.String },
  ClickedDisclosure: { key: Schema.String },
  ClickedSortHeader: { by: SortKeySchema },
  ChoseSortKey: { by: SortKeySchema },
  ClickedViewButton: { view: ViewSchema },
  ClickedPathLink: { prefix: Schema.String },
  ClickedRefresh: {},
  ClickedReload: {},
  ClickedCopyUrl: { key: Schema.String },
  ClickedQuickLook: { key: Schema.String },
  PressedShortcut: { shortcut: Shortcut },
  TypedCharacter: { char: Schema.String },
  ElapsedTypeahead: {},
  ClosedQuickLook: {},
  CompletedCopy: { copied: Schema.Boolean },
});
export type BrowserMessage = typeof BrowserMessage.Type;

export type H = Html.H<BrowserMessage>;

/** One ref per row or column item, by key, so keyboard moves can focus and scroll it. */
export const RowRef = Html.ref("Browser.row", "div");
/** The file view itself; it takes focus while nothing is selected. */
export const ViewRef = Html.ref("Browser.view", "div");

export type Dirs = Component.KeyedResults<typeof ListDir>;

/** A listing as the views need it: loaded (also while refetching), loading, or failed. */
export const lookupIn =
  (dirs: Dirs) =>
  (prefix: string): Loaded =>
    Option.match(dirs.get({ prefix }), {
      onNone: () => ({ _tag: "Loading" }),
      onSome: ({ result }) =>
        Option.match(AsyncResult.value(result), {
          onSome: (listing) => ({ _tag: "Loaded", listing }),
          onNone: () => (AsyncResult.isFailure(result) ? { _tag: "Failed" } : { _tag: "Loading" }),
        }),
    });

/** The typed error of a failed listing, if any. */
export const errorOf = (dirs: Dirs, prefix: string) =>
  Option.flatMap(dirs.get({ prefix }), ({ result }) => AsyncResult.error(result));

/** Builds the key payload into a shortcut, or undefined to leave the key to the browser. */
const shortcutOf = (key: Html.KeyPayload): Shortcut | undefined => {
  if (key.editable || key.composing) return undefined;
  if (key.meta || key.ctrl) {
    if (key.alt || key.shift) return undefined;
    if (key.key === "c" || key.key === "C") return "copy";
    if (key.key === "o" || key.key === "O" || key.key === "ArrowDown") return "open";
    if (key.key === "ArrowUp") return "parent";
    return undefined;
  }
  // `code`, not `key`: Alt changes the character on macOS
  if (key.alt) return key.code === "Digit1" ? "viewList" : key.code === "Digit2" ? "viewColumns" : undefined;
  switch (key.key) {
    case "ArrowUp":
      return "up";
    case "ArrowDown":
      return "down";
    case "ArrowRight":
      return "right";
    case "ArrowLeft":
      return "left";
    case "Home":
      return "home";
    case "End":
      return "end";
    case "PageUp":
      return "pageUp";
    case "PageDown":
      return "pageDown";
    case "Enter":
      return "open";
    case "Escape":
      return "escape";
    default:
      return undefined;
  }
};

/** Key handler shared by the file views and Quick Look. Space is typeahead mid-word, else Quick Look. */
export const keyMessage = (typing: boolean) => (key: Html.KeyPayload) => {
  const shortcut = shortcutOf(key);
  if (shortcut) return BrowserMessage.PressedShortcut({ shortcut });
  if (key.key === " " && !typing && !key.editable) return BrowserMessage.PressedShortcut({ shortcut: "quickLook" });
  if (!key.editable && Typeahead.isPrintable(key)) return BrowserMessage.TypedCharacter({ char: key.key });
  return undefined;
};

/** Keys a button acts on natively: Enter and Space click it. */
export const BUTTON_KEYS: ReadonlySet<string> = new Set(["Enter", " "]);
/** Keys media controls act on natively: play, seek and volume. */
export const MEDIA_KEYS: ReadonlySet<string> = new Set([" ", "Enter", "ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End"]);

/**
 * Key handler for a control inside a file view or Quick Look. The view's handler cancels the keys it
 * maps. Only the innermost handler runs, so `native` keys stop here with no message and the browser default runs.
 */
export const controlKeys = (native: ReadonlySet<string>, typing: boolean) => (key: Html.KeyPayload) =>
  native.has(key.key) && !key.meta && !key.ctrl && !key.alt ? undefined : keyMessage(typing)(key);
