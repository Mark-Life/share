import * as Alchemy from "alchemy";
import * as Cloudflare from "@alchemy.run/cloudflare";
import * as Effect from "effect/Effect";
import { ADMIN_PATH, JUNK_DAYS, JUNK_NS } from "./skills/share/scripts/meta.ts";

const JUNK_MAX_AGE_SECONDS = JUNK_DAYS * 24 * 60 * 60;
const DOMAIN = "share.mark-life.com";
/** Hashed admin bundles never change; the gate adds CSP and noindex to every admin response. */
const ADMIN_ASSET_HEADERS = `/${ADMIN_PATH}/assets/*\n  Cache-Control: private, max-age=31536000, immutable\n`;

export default Alchemy.Stack(
  "share",
  {
    providers: Cloudflare.providers(),
    state: Cloudflare.state(),
  },
  Effect.gen(function* () {
    const bucket = yield* Cloudflare.R2.Bucket("Bucket", {
      name: "mark-life-share",
      lifecycleRules: [
        {
          id: "expire-junk",
          prefix: `${JUNK_NS}/`,
          deleteObjectsTransition: { condition: { type: "Age", maxAge: JUNK_MAX_AGE_SECONDS } },
        },
      ],
    });

    const team = yield* Cloudflare.Access.Organization("Team", {
      authDomain: "mark-life.cloudflareaccess.com",
      name: "mark-life",
      // Alchemy sends `false` when unset; accounts created after 2026-10-05 reject it.
      strictServiceTokenAuth: true,
    });

    // "Log in with Cloudflare", limited to members of this account.
    const cloudflareLogin = yield* Cloudflare.Access.IdentityProvider("CloudflareLogin", {
      type: "cloudflare",
      name: "Cloudflare",
      config: { restrictToAccountMembers: true },
    });

    // Login wall for the admin page only; shares stay public.
    const admin = yield* Cloudflare.Access.Application("Admin", {
      type: "self_hosted",
      name: "share admin",
      domain: `${DOMAIN}/${ADMIN_PATH}`,
      sessionDuration: "720h",
      allowedIdps: [cloudflareLogin.identityProviderId],
      autoRedirectToIdentity: true,
      policies: [
        {
          name: "Cloudflare account members",
          decision: "allow",
          // `{}` matches members of the account this app lives in
          include: [{ cloudflareAccountMember: {} }],
        },
      ],
    });

    const worker = yield* Cloudflare.Worker("Worker", {
      name: "share",
      main: "./src/worker.ts",
      domain: DOMAIN,
      // `*.workers.dev` would serve the admin page without the login wall.
      workersDev: false,
      compatibility: { date: "2026-10-01" },
      // `build:admin` empties `dist/` first, so it holds only `admin/` and public paths never match an
      // asset. The Worker runs first on `/admin*` and checks the Access token before it serves the app, its JS or the API.
      assets: {
        directory: "./dist",
        htmlHandling: "auto-trailing-slash",
        // SPA mode would answer public R2 paths with the admin shell
        notFoundHandling: "none",
        runWorkerFirst: [`/${ADMIN_PATH}`, `/${ADMIN_PATH}/*`],
        headers: ADMIN_ASSET_HEADERS,
      },
      env: {
        BUCKET: bucket,
        ACCESS_AUD: admin.aud,
        ACCESS_TEAM_DOMAIN: team.authDomain,
      },
    });

    return { url: worker.url, bucket: bucket.bucketName };
  })
);
