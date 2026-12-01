// Local preview: the admin API over the test fixture, plus the built app and public files.
// Never imports worker.ts or calls `adminGate`, so nothing here can open the real gate.
import { CONTENT_SECURITY_POLICY } from "../src/api/gate.ts";
import { makeApi } from "../src/api/handler.ts";
import { API_PREFIX } from "../src/api/paths.ts";
import { ADMIN_PATH } from "../skills/share/scripts/meta.ts";
import { fakeBucket } from "../test/fake-bucket.ts";
import { bigFolder, fixture } from "../test/fixture.ts";

const PORT = Number(process.env.PORT ?? 8788);
const DIST = new URL("../dist/", import.meta.url).pathname;
const seed = [...fixture(), ...(process.env.BIG === "1" ? bigFolder() : [])];
const fake = fakeBucket(seed);
const bodies = new Map(seed.map((o) => [o.key, o]));
const api = makeApi();
const ADMIN = `/${ADMIN_PATH}`;

Bun.serve({
  port: PORT,
  fetch: async (request) => {
    const url = new URL(request.url);
    if (url.pathname.startsWith(`${API_PREFIX}/`)) {
      return api.fetch({ request, bucket: fake.bucket, email: "preview@localhost" });
    }
    if (url.pathname === ADMIN) return Response.redirect(`${url.origin}${ADMIN}/`, 301);
    if (url.pathname.startsWith(`${ADMIN}/`)) {
      const rel = url.pathname.endsWith("/") ? `${url.pathname}index.html` : url.pathname;
      const file = Bun.file(`${DIST}${rel.slice(1)}`);
      return (await file.exists())
        ? new Response(file, { headers: { "content-security-policy": CONTENT_SECURITY_POLICY } })
        : new Response("Not found", { status: 404 });
    }
    const key = decodeURIComponent(url.pathname.slice(1));
    const object = bodies.get(key.endsWith("/") ? `${key}index.html` : key);
    if (!object) return new Response("Not found", { status: 404 });
    return new Response(object.body ?? "x".repeat(Math.min(object.size ?? 0, 1000)), {
      headers: { "content-type": object.contentType ?? "application/octet-stream" },
    });
  },
});
console.log(`preview: http://localhost:${PORT}${ADMIN}/  (${seed.length} keys)`);
