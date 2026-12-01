import { Command, Query } from "@effect/ui";
import { Context, Effect, Layer, Ref, Schema } from "effect";
import { HttpApiClient } from "effect/http-api";
import { AdminApi, BadPrefix, FolderNotFound, Listing } from "../../src/api/schema.ts";

/**
 * The API could not be reached or answered something unexpected. An expired Access session lands
 * here too: `fetch` follows the redirect to the cross-origin login page and fails without a status.
 */
export class Unreachable extends Schema.TaggedError<Unreachable>()("Unreachable", { message: Schema.String }) {}

const ListDirError = Schema.Union([BadPrefix, FolderNotFound, Unreachable]);
type ListDirError = typeof ListDirError.Type;

const unreachable = (cause: { readonly message: string }) => Effect.fail(new Unreachable({ message: cause.message }));

class AdminClient extends Context.Service<
  AdminClient,
  {
    readonly list: (prefix: string) => Effect.Effect<Listing, ListDirError>;
    /** Rebuilds the server index. Later lists ask for an index at least this new, whichever isolate answers. */
    readonly refresh: Effect.Effect<Listing, ListDirError>;
  }
>()("admin/AdminClient") {
  static readonly layer = Layer.effect(
    AdminClient,
    Effect.gen(function* () {
      // a relative base fails to parse, so the client needs the page origin
      const client = yield* HttpApiClient.make(AdminApi, { baseUrl: location.origin });
      const since = yield* Ref.make<string | undefined>(undefined);
      const call = (query: Parameters<typeof client.files.list>[0]["query"]) =>
        client.files.list({ query }).pipe(
          Effect.catchTags({
            HttpClientError: unreachable,
            SchemaError: unreachable,
          })
        );
      return AdminClient.of({
        list: (prefix) =>
          Effect.flatMap(Ref.get(since), (at) => call(at === undefined ? { prefix } : { prefix, since: at })),
        refresh: call({ prefix: "", fresh: "1" }).pipe(Effect.tap((listing) => Ref.set(since, listing.indexedAt))),
      });
    })
  );
}

export class ListDir extends Query.Service<ListDir>()("admin/ListDir", {
  args: { prefix: Schema.String },
  success: Listing,
  error: ListDirError,
  staleTime: "30 seconds",
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const admin = yield* AdminClient;
      return ({ prefix }) => admin.list(prefix);
    })
  );
}

/** Rebuilds the server's index, then drops every cached listing so the watched folders refetch. */
export class RefreshListings extends Command.Service<RefreshListings>()("admin/RefreshListings", {
  invalidates: () => [ListDir],
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const admin = yield* AdminClient;
      return () => Effect.ignore(admin.refresh);
    })
  );
}

export const queriesLayer = Layer.mergeAll(ListDir.layer, RefreshListings.layer).pipe(Layer.provide(AdminClient.layer));
