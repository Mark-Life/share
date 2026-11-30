Bun project. `bun run typecheck` checks the CLI and infra (`tsconfig.json`) and the Worker (`src/tsconfig.json`, workers types).

- `alchemy.run.ts`: R2 bucket, Worker, and the Access app that guards `/admin`. Also the Zero Trust team and its Cloudflare login method. Deploy with `bun run deploy`.
- `src/`: the Worker. Public file serving and `/admin` (Cloudflare Access; `src/access.ts` checks the signed token). It never takes uploads: the CLI writes to R2 over S3.
- `skills/share/`: the agent skill. Its CLI must stay dependency-free so the skill works when installed alone.
- Local test: `bunx wrangler dev` against a config in gitignored `.scratch/` with an R2 binding `BUCKET` and vars `ACCESS_AUD`, `ACCESS_TEAM_DOMAIN`. Locally `/admin` answers 403: there is no Access token.
