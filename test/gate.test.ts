import { describe, expect, test } from "bun:test";
import { adminGate, isAdminPath } from "../src/api/gate.ts";

const TOKEN = "good-token";
const calls: string[] = [];
const gate = adminGate({
  verify: async (request) => (request.headers.get("cf-access-jwt-assertion") === TOKEN ? "me@example.com" : undefined),
  api: async (request, email) => {
    calls.push(`api ${new URL(request.url).pathname} ${email}`);
    return Response.json({ ok: true });
  },
  assets: async (request) => {
    const { pathname } = new URL(request.url);
    calls.push(`assets ${pathname}`);
    return pathname === "/admin/" ? new Response("<html>", { headers: { "content-type": "text/html" } }) : new Response("nope", { status: 404 });
  },
});

const get = (path: string, token?: string) =>
  gate(new Request(`https://share.example${path}`, token ? { headers: { "cf-access-jwt-assertion": token } } : {}));

describe("adminGate", () => {
  for (const path of ["/admin", "/admin/", "/admin/assets/index-abc.js", "/admin/api/list?prefix=", "/admin/api/session"]) {
    test(`403 without a token: ${path}`, async () => {
      calls.length = 0;
      expect((await get(path)).status).toBe(403);
      expect((await get(path, "forged")).status).toBe(403);
      expect(calls).toEqual([]);
    });
  }
  test("API paths go to the API with the verified email, no-store", async () => {
    calls.length = 0;
    const response = await get("/admin/api/list?prefix=", TOKEN);
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(response.headers.get("x-robots-tag")).toBe("noindex");
    expect(calls).toEqual(["api /admin/api/list me@example.com"]);
  });
  test("the shell comes from assets with CSP", async () => {
    const response = await get("/admin/", TOKEN);
    expect(response.status).toBe(200);
    expect(response.headers.get("content-security-policy")).toContain("frame-ancestors 'none'");
  });
  test("asset misses stay 404", async () => {
    expect((await get("/admin/x", TOKEN)).status).toBe(404);
  });
});

test("isAdminPath matches /admin and below only", () => {
  expect(isAdminPath("/admin")).toBe(true);
  expect(isAdminPath("/admin/x")).toBe(true);
  expect(isAdminPath("/admin-like/")).toBe(false);
  expect(isAdminPath("/administrator")).toBe(false);
  expect(isAdminPath("/x/admin/")).toBe(false);
});
