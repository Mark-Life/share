import { BrowserHost } from "@effect/ui/html";
import { Effect, Layer } from "effect";
import { FetchHttpClient } from "effect/http";
import { App } from "./App.ts";
import "./styles.css";

const root = document.getElementById("app");
if (root === null) throw new Error("missing #app");

// dev only: the import sits behind `import.meta.env.DEV`, so builds drop it
const devTools = import.meta.env.DEV
  ? Layer.unwrap(
      Effect.promise(async () => {
        const { DevTools } = await import("@effect/ui-devtools");
        return DevTools.layer();
      })
    )
  : Layer.empty;

const Main = BrowserHost.mount(App, { initialHash: location.hash }, root).pipe(
  Layer.provide([FetchHttpClient.layer, devTools])
);

Layer.launch(Main).pipe(Effect.runFork);
