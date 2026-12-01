import { Command, Query } from "@effect/ui";
import { Context, Effect, Layer, Schema } from "effect";
import { HttpApiClient } from "effect/http-api";
import { AdminApi, BadPrefix, FolderNotFound, Listing, Session } from "../../src/api/schema.ts";

/**
 * The API could not be reached or answered something unexpected. An expired Access session lands
 * here too: `fetch` follows the redirect to the cross-origin login page and fails without a status.
 */
export class Unreachable extends Schema.TaggedError<Unreachable>()("Unreachable", { message: Schema.String }) {}

export const ListDirError = Schema.Union([BadPrefix, FolderNotFound, Unreachable]);
export type ListDirError = typeof ListDirError.Type;

const unreachable = (cause: { readonly message: string }) => Effect.fail(new Unreachable({ message: cause.message }));

export class AdminClient extends Context.Service<
  AdminClient,
  {
    readonly list: (prefix: string) => Effect.Effect<Listing, ListDirError>;
    readonly session: Effect.Effect<Session, Unreachable>;
  }
>()("admin/AdminClient") {
  static readonly layer = Layer.effect(
    AdminClient,
    Effect.gen(function* () {
      // a relative base fails to parse, so the client needs the page origin
      const client = yield* HttpApiClient.make(AdminApi, { baseUrl: location.origin });
      return AdminClient.of({
        list: (prefix) =>
          client.files.list({ query: { prefix } }).pipe(
            Effect.catchTags({
              HttpClientError: unreachable,
              SchemaError: unreachable,
            })
          ),
        session: client.files.session().pipe(Effect.catch(unreachable)),
      });
    })
  );
}

export interface Session extends Schema.Schema.Type<typeof Session> {}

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

export class GetSession extends Query.Service<GetSession>()("admin/GetSession", {
  success: Session,
  error: Unreachable,
  staleTime: "1 hour",
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const admin = yield* AdminClient;
      return () => admin.session;
    })
  );
}

/** Drops every cached listing, so the watched folders refetch from the server's index. */
export const RefreshListings = Command.make("admin/RefreshListings", {}, () => ListDir.invalidate());

export const queriesLayer = Layer.mergeAll(ListDir.layer, GetSession.layer).pipe(Layer.provide(AdminClient.layer));
