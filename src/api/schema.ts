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
  /** Ends with `/`. */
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
  /** The listed folder itself; null at the root. */
  folder: Schema.NullOr(Folder),
  entries: Schema.Array(Entry),
  indexedAt: Schema.String,
});
export interface Listing extends Schema.Schema.Type<typeof Listing> {}

export const Session = Schema.Struct({ email: Schema.String });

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
      .add(HttpApiEndpoint.get("session", "/session", { success: Session }))
      .add(
        HttpApiEndpoint.get("list", "/list", {
          query: { prefix: Schema.String },
          success: Listing,
          error: [BadPrefix, FolderNotFound],
        })
      )
  )
  .prefix(API_PREFIX);
