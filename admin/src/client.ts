import { Command, Query } from "@effect/ui";
import { Context, Effect, Layer, Schema } from "effect";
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
    /** `fresh`: the server rebuilds its index before it answers. */
    readonly list: (prefix: string, fresh?: boolean) => Effect.Effect<Listing, ListDirError>;
  }
>()("admin/AdminClient") {
  static readonly layer = Layer.effect(
    AdminClient,
    Effect.gen(function* () {
      // a relative base fails to parse, so the client needs the page origin
      const client = yield* HttpApiClient.make(AdminApi, { baseUrl: location.origin });
      return AdminClient.of({
        list: (prefix, fresh = false) =>
          client.files.list({ query: fresh ? { prefix, fresh: "1" } : { prefix } }).pipe(
            Effect.catchTags({
              HttpClientError: unreachable,
              SchemaError: unreachable,
            })
          ),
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
      return () => Effect.ignore(admin.list("", true));
    })
  );
}

export const queriesLayer = Layer.mergeAll(ListDir.layer, RefreshListings.layer).pipe(Layer.provide(AdminClient.layer));
