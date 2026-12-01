import { Context, Effect, Layer } from "effect";
import { HttpRouter, HttpServer } from "effect/http";
import { HttpApiBuilder } from "effect/http-api";
import { AdminUser, Bucket, type BucketLike } from "./bucket.ts";
import { IndexLoader } from "./index.ts";
import { childrenOf, isValidPrefix } from "./listing.ts";
import { AdminApi, BadPrefix, FolderNotFound } from "./schema.ts";

const FilesLive = HttpApiBuilder.group(AdminApi, "files", (handlers) =>
  Effect.gen(function* () {
    const loader = yield* IndexLoader;
    return handlers
      .handle("session", () => Effect.map(AdminUser, ({ email }) => ({ email })))
      .handle("list", ({ query: { prefix } }) =>
        Effect.gen(function* () {
          if (!isValidPrefix(prefix)) return yield* new BadPrefix({ prefix });
          const index = yield* Effect.orDie(loader.load);
          const listing = childrenOf(index, prefix);
          if (!listing) return yield* new FolderNotFound({ prefix });
          return listing;
        })
      );
  })
).pipe(Layer.provide(IndexLoader.layer));

const AppLive = HttpApiBuilder.layer(AdminApi).pipe(Layer.provide(FilesLive), Layer.provide(HttpServer.layerServices));

/** A fresh API with its own index cache. The Worker keeps one per isolate; tests make one each. */
export const makeApi = () => {
  const { handler, dispose } = HttpRouter.toWebHandler(AppLive, { disableLogger: true });
  return {
    dispose,
    fetch: ({ request, bucket, email }: { request: Request; bucket: BucketLike; email: string }) =>
      handler(request, Context.make(Bucket, bucket).pipe(Context.add(AdminUser, { email }))),
  };
};

export const api = makeApi();
