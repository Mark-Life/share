import { BrowserHost } from "@effect/ui/html";
import { Effect, Layer } from "effect";
import { FetchHttpClient } from "effect/http";
import { App } from "./App.ts";
import "./styles.css";

const root = document.getElementById("app");
if (root === null) throw new Error("missing #app");

const Main = BrowserHost.mount(App, { initialHash: location.hash }, root).pipe(Layer.provide(FetchHttpClient.layer));

Layer.launch(Main).pipe(Effect.runFork);
