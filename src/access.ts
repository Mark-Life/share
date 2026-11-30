import { createRemoteJWKSet, jwtVerify } from "jose";
import type { Env } from "./worker.ts";

type Jwks = ReturnType<typeof createRemoteJWKSet>;

// One key set per isolate, so the signing keys are fetched once and cached.
const jwksByTeam = new Map<string, Jwks>();

const jwksFor = (teamDomain: string) => {
  const cached = jwksByTeam.get(teamDomain);
  if (cached) return cached;
  const jwks = createRemoteJWKSet(new URL(`https://${teamDomain}/cdn-cgi/access/certs`));
  jwksByTeam.set(teamDomain, jwks);
  return jwks;
};

/**
 * Email of the user Cloudflare Access let in, or undefined. Checks the signed
 * `Cf-Access-Jwt-Assertion` token, so a request that reached the Worker without
 * passing Access gets nothing.
 */
export const accessUser = async ({ request, env }: { request: Request; env: Env }) => {
  const token = request.headers.get("cf-access-jwt-assertion");
  if (!token) return undefined;
  try {
    const { payload } = await jwtVerify(token, jwksFor(env.ACCESS_TEAM_DOMAIN), {
      issuer: `https://${env.ACCESS_TEAM_DOMAIN}`,
      audience: env.ACCESS_AUD,
    });
    return typeof payload.email === "string" ? payload.email : "";
  } catch {
    return undefined;
  }
};
