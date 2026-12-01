import { Context } from "effect";

export interface BucketObject {
  readonly key: string;
  readonly size: number;
  readonly etag: string;
  readonly uploaded: Date;
  readonly httpMetadata?: { readonly contentType?: string | undefined } | undefined;
}

export interface BucketPage {
  readonly objects: readonly BucketObject[];
  readonly truncated: boolean;
  readonly cursor?: string | undefined;
}

export interface BucketListOptions {
  readonly prefix?: string;
  readonly cursor?: string;
  readonly limit?: number;
  readonly include?: ("httpMetadata" | "customMetadata")[];
}

export interface BucketBody {
  readonly etag: string;
  text(): Promise<string>;
}

/** The part of `R2Bucket` the admin API reads, so tests can pass an in-memory bucket. */
export interface BucketLike {
  list(options: BucketListOptions): Promise<BucketPage>;
  get(key: string): Promise<BucketBody | null>;
}

export class Bucket extends Context.Service<Bucket, BucketLike>()("share/Bucket") {}

/** Email of the user Cloudflare Access let in; set per request by the gate. */
export class AdminUser extends Context.Service<AdminUser, { readonly email: string }>()("share/AdminUser") {}
