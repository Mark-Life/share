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
    const indexFor = (fresh: boolean, since: string | undefined) =>
      Effect.gen(function* () {
        if (fresh) return yield* loader.refresh;
        const index = yield* loader.load;
        return since !== undefined && index.indexedAt < since ? yield* loader.refresh : index;
      });
    return handlers.handle("list", ({ query: { prefix, fresh, since } }) =>
      Effect.gen(function* () {
        if (!isValidPrefix(prefix)) return yield* new BadPrefix({ prefix });
        const index = yield* Effect.orDie(indexFor(fresh !== undefined, since));
        const listing = childrenOf(index, prefix);
        if (!listing) return yield* new FolderNotFound({ prefix });
        const { email } = yield* AdminUser;
        return { ...listing, email };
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
