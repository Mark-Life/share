# share

Publish files and multi-file HTML demos at a public URL, from any machine, by any agent. The CLI uploads straight to R2 over its S3 API; one Worker serves the files and shows an admin list. Infra is [Alchemy](https://alchemy.run) v2.

```bash
bun skills/share/scripts/share.ts put ./demo --ns myrepo/demos
# https://share.mark-life.com/myrepo/demos/demo-k3f9/
```

## How it works

- Keys are `<namespace>/<slug>-<random4>/<file>`, or `<namespace>/<slug>/<file>` with `put --exact`. A `_meta.json` in each prefix marks it as a share.
- `robots.txt` disallows everything except shares put with `--robots allow` and namespaces opened with `share robots`. `share robots <ns> allow` opens a whole namespace the same way. Each open path has an empty `_crawl/<path>` marker, and the Worker builds `Allow` lines from those markers. Files outside them get `x-robots-tag: noindex`.
- `GET /<path>/` serves `index.html`; `/<path>` redirects to `/<path>/` when it is a folder. HTML is `no-cache`, other files are cached for an hour. Byte ranges work, so videos seek.
- `/admin` lists every share by namespace. Cloudflare Access guards it: you log in with your Cloudflare account, and only members of the account get in. The Worker also checks the token Access signs, and `workers.dev` is off, so nothing reaches the page around Access. The `admin` namespace is reserved.
- An R2 lifecycle rule deletes everything under `junk/` after 30 days.

## Deploy

```bash
bun install
SHARE_ACCESS_TEAM_DOMAIN=<team>.cloudflareaccess.com bun run deploy   # alchemy deploy --stage prod
```

State lives in Cloudflare (`Cloudflare.state()`), so any machine logged in with `alchemy profile` can deploy.

The account needs Zero Trust turned on, with the Cloudflare login method (Zero Trust → Integrations → Identity providers). New Zero Trust setups add it by default. `SHARE_ACCESS_TEAM_DOMAIN` is the team domain from Zero Trust → Settings.

## Agent skill

`skills/share/` is the skill: `SKILL.md` plus a zero-dependency Bun CLI. Install with:

```bash
bunx skills add mark-life/share
```

The CLI reads `SHARE_URL`, `SHARE_S3_ENDPOINT`, `SHARE_BUCKET`, `SHARE_ACCESS_KEY_ID` and `SHARE_SECRET_ACCESS_KEY` from the environment or `~/.agents/.env.local`. The keys come from an R2 API token (Object Read & Write, scoped to the bucket), made in the dashboard under R2 > Manage API tokens.
