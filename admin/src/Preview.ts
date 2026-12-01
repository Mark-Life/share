import type { Entry } from "../../src/api/schema.ts";
import { dateText, EntryIcon, expiryTitle, sizeText } from "./EntryParts.ts";
import { kindOf, previewKind, shownName } from "./format.ts";
import { labelOf } from "./tree.ts";
import { Icon } from "./icons.ts";
import { BrowserMessage, BUTTON_KEYS, controlKeys, keyMessage, MEDIA_KEYS, type H } from "./model.ts";

interface MediaOptions {
  readonly size: "small" | "large";
  readonly typing: boolean;
  readonly failed: boolean;
}

/**
 * The file itself, by type. SVG goes in `<img>` so its scripts never run. HTML runs in a sandbox without
 * `allow-same-origin`: an opaque origin that cannot read `/admin/api`. Media controls keep their own keys.
 */
const PreviewMedia = (h: H, entry: Entry, { size, typing, failed }: MediaOptions) => {
  const mediaKeys = controlKeys(MEDIA_KEYS, typing);
  const kind = failed ? "none" : previewKind(entry);
  const url = entry.url;
  const box = size === "small" ? "max-h-48 w-full" : "h-full w-full";
  const failure = BrowserMessage.FailedPreview({ key: entry.key });
  if (url === null || kind === "none" || kind === "audio")
    return kind === "audio" && url !== null
      ? h.audio
          .attrs({ src: url, controls: "", preload: "metadata" })
          .class("w-full")
          .on("keydown", mediaKeys, { preventDefault: true })
          .on("error", failure)
      : h.div.class("flex items-center justify-center py-8 text-muted-foreground").children(EntryIcon(h, entry, false).class("size-16"));
  switch (kind) {
    case "image":
      return h.img.class(box, "object-contain").attrs({ src: url, alt: entry.name, loading: "lazy" }).on("error", failure);
    case "video":
      return h.video
        .class(box, "bg-black")
        .attrs({ src: url, controls: "", preload: "metadata" })
        .on("keydown", mediaKeys, { preventDefault: true })
        .on("error", failure);
    case "pdf":
      return size === "small"
        ? h.div.class("flex items-center justify-center py-8 text-muted-foreground").children(Icon(h, "file", "size-16"))
        : h.iframe.class(box, "bg-white").attrs({ src: url, title: entry.name });
    // the browser's plain-text page follows the iframe's color scheme; HTML pages keep their own white page
    case "html":
    case "text":
      return h.iframe
        .class(box, "rounded-sm border", kind === "html" ? "bg-white" : "bg-background", size === "small" && "h-48")
        .attrs({ src: url, title: entry.name, sandbox: kind === "html" ? "allow-scripts" : "", loading: "lazy" });
  }
};

const Fact = (h: H, label: string, value: string, title?: string) =>
  h.div.class("flex gap-2").children(
    h.dt.class("w-20 shrink-0 text-right text-muted-foreground").children(label),
    h.dd.class("min-w-0 break-words").attrs(title === undefined ? {} : { title }).children(h.bdi(shownName(value)))
  );

const Facts = (h: H, entry: Entry, now: Date) => {
  const share = entry._tag === "Folder" ? entry.share : null;
  return h.dl.class("space-y-1 text-xs").children(
    Fact(h, "Kind", kindOf(entry)),
    Fact(h, "Size", sizeText(entry)),
    entry._tag === "Folder" && Fact(h, "Files", String(entry.files)),
    Fact(h, "Modified", dateText(entry, now), expiryTitle(entry, now)),
    share && Fact(h, "Title", share.title),
    share && share.host !== "" && Fact(h, "Host", share.host),
    share && share.updatedAt !== "" && Fact(h, "Updated", dateText({ ...entry, modified: share.updatedAt }, now)),
    Fact(h, "Robots", entry.robots === "allow" ? "Allow" : entry.robots === "inherited" ? "Allow (parent)" : "Deny"),
    Fact(h, "URL", entry.url ?? "No public URL")
  );
};

export const PreviewPane = (h: H, { entry, now, typing, failed }: { entry: Entry; now: Date; typing: boolean; failed: boolean }) =>
  h.aside
    .key(`preview:${entry.key}`)
    .class("flex h-full w-72 shrink-0 flex-col gap-3 overflow-y-auto p-3")
    .attrs({ "aria-label": "Preview" })
    .children(
      PreviewMedia(h, entry, { size: "small", typing, failed }),
      h.p.class("break-words text-center font-medium").children(h.bdi(shownName(labelOf(entry)))),
      Facts(h, entry, now)
    );

/** Space bar preview, as a modal dialog. Arrow keys keep moving the selection behind it. */
export const QuickLook = (
  h: H,
  { entry, open, typing, failed }: { entry: Entry | undefined; open: boolean; typing: boolean; failed: boolean }
) =>
  h.dialog
    .class(
      "m-auto h-[80vh] w-[min(64rem,90vw)] overflow-hidden rounded-lg border bg-popover p-0 text-popover-foreground shadow-2xl backdrop:bg-black/40"
    )
    .attrs({ "aria-label": entry ? `Quick Look: ${entry.name}` : "Quick Look" })
    .modal(open && entry !== undefined)
    .on("cancel", BrowserMessage.ClosedQuickLook())
    .on("close", BrowserMessage.ClosedQuickLook())
    .on("keydown", keyMessage(typing), { preventDefault: true })
    // content only while open: a closed dialog would still load the file on every selection change
    .children(
      open &&
        entry &&
        h.div.class("flex h-full flex-col").children(
          h.header.class("flex h-9 shrink-0 items-center gap-2 border-b px-3").children(
            EntryIcon(h, entry, false),
            h.span
              .class("min-w-0 flex-1 truncate font-medium")
              .attrs({ title: shownName(labelOf(entry)) })
              .children(h.bdi(shownName(labelOf(entry)))),
            h.button
              .class("inline-flex size-6 items-center justify-center rounded-sm hover:bg-muted")
              .attrs({ type: "button", "aria-label": "Close Quick Look" })
              .on("click", BrowserMessage.ClosedQuickLook())
              .on("keydown", controlKeys(BUTTON_KEYS, typing), { preventDefault: true })
              .children(Icon(h, "close"))
          ),
          h.div.class("flex min-h-0 flex-1 items-center justify-center bg-muted p-2").children(PreviewMedia(h, entry, { size: "large", typing, failed }))
        )
    );
