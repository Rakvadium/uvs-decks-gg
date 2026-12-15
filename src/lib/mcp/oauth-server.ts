import { ConvexHttpClient } from "convex/browser";
import { api } from "../../../convex/_generated/api";
import type { McpEntitlement } from "../../../convex/validators";
import {
  hashOAuthSecret,
  MCP_BRIDGE_PROVIDER_ID,
  MCP_OAUTH_SCOPES,
} from "@shared/mcp-oauth";

export const OAUTH_CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Authorization, Content-Type, MCP-Protocol-Version",
};

export function resolveOAuthOrigin(request: Request): string {
  const url = new URL(request.url);
  const forwardedHost = request.headers.get("x-forwarded-host")?.split(",")[0]?.trim();
  const host = forwardedHost || request.headers.get("host") || url.host;
  const forwardedProto = request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim();
  const isLocal =
    host.startsWith("localhost") ||
    host.startsWith("127.0.0.1") ||
    host.includes(".localhost");
  const protocol = forwardedProto || (isLocal ? url.protocol.replace(/:$/, "") : "https");
  return `${protocol}://${host}`;
}

export function buildProtectedResourceMetadata(origin: string) {
  return {
    resource: `${origin}/api/mcp`,
    authorization_servers: [origin],
    scopes_supported: [...MCP_OAUTH_SCOPES],
    bearer_methods_supported: ["header"],
    resource_name: "TCGDecks.gg MCP Server",
    resource_documentation: `${origin}/billing`,
  };
}

export function buildAuthorizationServerMetadata(origin: string) {
  return {
    issuer: origin,
    authorization_endpoint: `${origin}/oauth/authorize`,
    token_endpoint: `${origin}/api/oauth/token`,
    registration_endpoint: `${origin}/api/oauth/register`,
    revocation_endpoint: `${origin}/api/oauth/revoke`,
    response_types_supported: ["code"],
    response_modes_supported: ["query"],
    grant_types_supported: ["authorization_code", "refresh_token"],
    token_endpoint_auth_methods_supported: [
      "none",
      "client_secret_post",
      "client_secret_basic",
    ],
    revocation_endpoint_auth_methods_supported: [
      "none",
      "client_secret_post",
      "client_secret_basic",
    ],
    code_challenge_methods_supported: ["S256"],
    scopes_supported: [...MCP_OAUTH_SCOPES],
  };
}

export function resolveConvexSiteUrl(): string {
  const explicit = process.env.CONVEX_SITE_URL?.trim();
  if (explicit) return explicit.replace(/\/+$/, "");

  const cloudUrl = (
    process.env.CONVEX_URL ?? process.env.NEXT_PUBLIC_CONVEX_URL ?? ""
  ).trim();
  if (!cloudUrl) {
    throw new Error("Missing CONVEX_SITE_URL / NEXT_PUBLIC_CONVEX_URL");
  }
  if (cloudUrl.includes(".convex.cloud")) {
    return cloudUrl.replace(/\/+$/, "").replace(".convex.cloud", ".convex.site");
  }
  // Local Convex dev backend runs HTTP actions on port + 1 (e.g. 3210 -> 3211).
  const parsed = new URL(cloudUrl);
  if (parsed.port) {
    parsed.port = String(Number.parseInt(parsed.port, 10) + 1);
  }
  return parsed.origin;
}

export function resolveConvexCloudUrl(): string {
  const url = (process.env.CONVEX_URL ?? process.env.NEXT_PUBLIC_CONVEX_URL ?? "").trim();
  if (!url) {
    throw new Error("Missing NEXT_PUBLIC_CONVEX_URL");
  }
  return url;
}

export function getMcpInternalSecret(): string {
  const secret = process.env.MCP_INTERNAL_SECRET?.trim();
  if (!secret) {
    throw new Error("MCP_INTERNAL_SECRET is not configured on this server.");
  }
  return secret;
}

export async function callConvexMcpInternal<T>(
  path: string,
  body: Record<string, unknown>,
): Promise<{ status: number; data: T }> {
  const baseUrl = resolveConvexSiteUrl();
  const secret = getMcpInternalSecret();
  const response = await fetch(`${baseUrl}${path}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${secret}`,
    },
    body: JSON.stringify(body),
    cache: "no-store",
  });
  const data = (await response.json()) as T;
  return { status: response.status, data };
}

export type VerifiedMcpTokenResult =
  | {
      valid: true;
      userId: string;
      clientId: string;
      clientName: string;
      scope: string;
      resource?: string;
      entitlement: McpEntitlement;
    }
  | {
      valid: false;
      reason: string;
    };

export async function verifyMcpAccessToken(
  accessToken: string,
): Promise<VerifiedMcpTokenResult> {
  const { data } = await callConvexMcpInternal<VerifiedMcpTokenResult>(
    "/mcp-internal/oauth/verify",
    { accessToken },
  );
  return data;
}

export async function consumeMcpRateLimit(
  userId: string,
  kind: "read" | "write" | "feature_request",
): Promise<{ ok: boolean; retryAfterMs?: number }> {
  const { data } = await callConvexMcpInternal<{ ok: boolean; retryAfterMs?: number }>(
    "/mcp-internal/rate-limit",
    { userId, kind },
  );
  return data;
}

interface CachedConvexJwt {
  jwt: string;
  expiresAt: number;
}

const JWT_CACHE_TTL_MS = 5 * 60 * 1000;
const JWT_CACHE_MAX_ENTRIES = 500;
const jwtCache = new Map<string, CachedConvexJwt>();

/**
 * Mints a short-lived `@convex-dev/auth` JWT for a verified MCP OAuth access token via
 * the server-only `mcp-bridge` provider in `convex/auth.ts`.
 */
export async function mintConvexJwtForMcpToken(accessToken: string): Promise<string> {
  const cacheKey = await hashOAuthSecret(accessToken);
  const now = Date.now();
  const cached = jwtCache.get(cacheKey);
  if (cached && cached.expiresAt > now) {
    return cached.jwt;
  }

  const client = new ConvexHttpClient(resolveConvexCloudUrl());
  const secret = getMcpInternalSecret();
  const result = (await client.action(api.auth.signIn, {
    provider: MCP_BRIDGE_PROVIDER_ID,
    params: { accessToken, secret },
  })) as { tokens?: { token?: string | null } | null } | null;

  const jwt = result?.tokens?.token;
  if (!jwt) {
    throw new Error("Could not mint Convex session token for MCP access token.");
  }

  if (jwtCache.size >= JWT_CACHE_MAX_ENTRIES) {
    const oldestKey = jwtCache.keys().next().value;
    if (oldestKey) jwtCache.delete(oldestKey);
  }
  jwtCache.set(cacheKey, { jwt, expiresAt: now + JWT_CACHE_TTL_MS });
  return jwt;
}

export function extractBasicAuthCredentials(
  authHeader: string | null,
): { clientId: string; clientSecret: string } | null {
  if (!authHeader) return null;
  const match = authHeader.match(/^Basic\s+(.+)$/i);
  if (!match?.[1]) return null;
  try {
    const decoded = Buffer.from(match[1].trim(), "base64").toString("utf8");
    const colon = decoded.indexOf(":");
    if (colon === -1) return null;
    return {
      clientId: decodeURIComponent(decoded.slice(0, colon)),
      clientSecret: decodeURIComponent(decoded.slice(colon + 1)),
    };
  } catch {
    return null;
  }
}
