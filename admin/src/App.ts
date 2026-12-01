import { Component } from "@effect/ui";
import { Html } from "@effect/ui/html";
import { ToastProvider } from "@effect/ui-kit/Toast";
import { Schema } from "effect";
import { Browser } from "./Browser.ts";
import { queriesLayer } from "./client.ts";

const TOAST =
  "flex items-center gap-2 rounded-lg border bg-popover px-3 py-2 text-popover-foreground shadow-lg transition-[opacity,translate] duration-200 motion-reduce:transition-none data-[ending-style]:translate-y-2 data-[ending-style]:opacity-0 data-[starting-style]:translate-y-2 data-[starting-style]:opacity-0 data-[limited]:hidden";

const AppNoDeps = Html.component({
  name: "App",
  props: Schema.Struct({ initialHash: Schema.String }),
  model: Schema.Null,
  message: Schema.Never,
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) =>
    ToastProvider(h, {
      props: { limit: 2, timeout: 2500 },
      view: (toaster) =>
        h.div.class("contents").children(
          Browser(h, { props: { initialHash: h.props.initialHash } }),
          toaster
            .viewport(
              h.div.class(
                "fixed inset-auto right-4 bottom-8 m-0 flex w-64 flex-col-reverse gap-2 overflow-visible border-0 bg-transparent p-0"
              )
            )
            .children(
              toaster.toasts.map((toast) =>
                toaster
                  .root({ element: h.div.class(TOAST), toast })
                  .children(
                    toaster
                      .title({ element: h.p.class(toast.type === "error" ? "text-destructive" : ""), toast })
                      .children(toast.title ?? "")
                  )
              )
            )
        ),
    }),
});

export const App = AppNoDeps.pipe(Component.provide(queriesLayer));
