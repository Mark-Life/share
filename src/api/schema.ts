import { Schema } from "effect";
import { HttpApi, HttpApiEndpoint, HttpApiGroup } from "effect/http-api";
import { API_PREFIX } from "./paths.ts";

/** `allow`: own `_crawl/` marker. `inherited`: an ancestor's marker. `deny`: none. */
export const Robots = Schema.Literals(["allow", "inherited", "deny"]);
export type Robots = typeof Robots.Type;

export const ShareInfo = Schema.Struct({
  title: Schema.String,
  entry: Schema.String,
  host: Schema.String,
  updatedAt: Schema.String,
  /** False when `_meta.json` did not decode: the title falls back to the slug. */
  metaValid: Schema.Boolean,
});
export interface ShareInfo extends Schema.Schema.Type<typeof ShareInfo> {}

export const Folder = Schema.TaggedStruct("Folder", {
  key: Schema.String,
  name: Schema.String,
  /** Public URL path, or null when no public URL reaches the folder. */
  url: Schema.NullOr(Schema.String),
  files: Schema.Number,
  bytes: Schema.Number,
  modified: Schema.NullOr(Schema.String),
  robots: Robots,
  share: Schema.NullOr(ShareInfo),
});
export interface Folder extends Schema.Schema.Type<typeof Folder> {}

export const File = Schema.TaggedStruct("File", {
  key: Schema.String,
  name: Schema.String,
  url: Schema.NullOr(Schema.String),
  size: Schema.Number,
  modified: Schema.String,
  contentType: Schema.NullOr(Schema.String),
  robots: Robots,
});
export interface File extends Schema.Schema.Type<typeof File> {}

export const Entry = Schema.Union([Folder, File]);
export type Entry = typeof Entry.Type;

export const Listing = Schema.Struct({
  prefix: Schema.String,
  folder: Schema.NullOr(Folder),
  entries: Schema.Array(Entry),
  indexedAt: Schema.String,
  email: Schema.String,
});
export interface Listing extends Schema.Schema.Type<typeof Listing> {}

export class BadPrefix extends Schema.TaggedError<BadPrefix>()(
  "BadPrefix",
  { prefix: Schema.String },
  { httpApiStatus: 400 }
) {}

export class FolderNotFound extends Schema.TaggedError<FolderNotFound>()(
  "FolderNotFound",
  { prefix: Schema.String },
  { httpApiStatus: 404 }
) {}

export const AdminApi = HttpApi.make("admin")
  .add(
    HttpApiGroup.make("files")
      .add(
        HttpApiEndpoint.get("list", "/list", {
          query: {
            prefix: Schema.String,
            /** `1` rebuilds the server index first, so Refresh never shows a cached tree. */
            fresh: Schema.optional(Schema.Literal("1")),
            /** An `indexedAt` the answer must not be older than: other isolates rebuild after a Refresh. */
            since: Schema.optional(Schema.String),
          },
          success: Listing,
          error: [BadPrefix, FolderNotFound],
        })
      )
  )
  .prefix(API_PREFIX);
