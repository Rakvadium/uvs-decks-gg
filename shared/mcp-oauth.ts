/**
 * Pure OAuth 2.1 + PKCE + Dynamic Client Registration helpers for TCGDecks.gg MCP.
 * Runtime-agnostic (Web Crypto only): shared by src/ (`@shared/mcp-oauth`) and convex/.
 */
import { bytesToBase64Url, randomToken, sha256Hex } from "./auth-handoff";

export const MCP_BRIDGE_PROVIDER_ID = "mcp-bridge";

export const MCP_OAUTH_SCOPES = ["mcp:read", "mcp:write"] as const;
export type McpOAuthScope = (typeof MCP_OAUTH_SCOPES)[number];

export const DEFAULT_MCP_OAUTH_SCOPE = "mcp:read mcp:write";

/** Authorization code TTL: 5 minutes (RFC 6749 recommends <= 10 min). */
export const OAUTH_AUTH_CODE_TTL_MS = 5 * 60 * 1000;
/** Access token TTL: 1 hour. */
export const OAUTH_ACCESS_TOKEN_TTL_MS = 60 * 60 * 1000;
/** Refresh token TTL: 30 days. */
export const OAUTH_REFRESH_TOKEN_TTL_MS = 30 * 24 * 60 * 60 * 1000;

export const OAUTH_ACCESS_TOKEN_TTL_SECONDS = Math.floor(OAUTH_ACCESS_TOKEN_TTL_MS / 1000);

const VALID_SCOPE_SET = new Set<string>(MCP_OAUTH_SCOPES);
const PKCE_VERIFIER_PATTERN = /^[A-Za-z0-9._~-]{43,128}$/;
const PKCE_CHALLENGE_PATTERN = /^[A-Za-z0-9_-]{43,128}$/;
const DISALLOWED_CUSTOM_SCHEMES = new Set([
  "javascript:",
  "data:",
  "vbscript:",
  "file:",
  "blob:",
  "about:",
]);

export function timingSafeEqualString(a: string, b: string): boolean {
  const encoder = new TextEncoder();
  const aBytes = encoder.encode(a);
  const bBytes = encoder.encode(b);
  const len = Math.max(aBytes.length, bBytes.length);
  let mismatch = aBytes.length ^ bBytes.length;
  for (let i = 0; i < len; i++) {
    mismatch |= (aBytes[i] ?? 0) ^ (bBytes[i] ?? 0);
  }
  return mismatch === 0;
}

export function generateOpaqueOAuthToken(prefix: string, byteLength = 32): string {
  return `${prefix}${randomToken(byteLength)}`;
}

export async function hashOAuthSecret(value: string): Promise<string> {
  return sha256Hex(value);
}

/**
 * Parses and validates space-separated OAuth scopes.
 * - Omitted/blank defaults to `"mcp:read mcp:write"`.
 * - Rejects unknown scopes (returns `null`).
 */
export function parseAndValidateMcpScope(raw: string | null | undefined): string | null {
  const trimmed = (raw ?? "").trim();
  if (!trimmed) return DEFAULT_MCP_OAUTH_SCOPE;

  const requested = trimmed.split(/\s+/);
  const seen = new Set<McpOAuthScope>();
  for (const token of requested) {
    if (!VALID_SCOPE_SET.has(token)) {
      return null;
    }
    seen.add(token as McpOAuthScope);
  }
  if (seen.size === 0) return null;
  // Preserve canonical order (`mcp:read` first if present, then `mcp:write`).
  return MCP_OAUTH_SCOPES.filter((scope) => seen.has(scope)).join(" ");
}

export function scopeIncludes(scopeString: string, required: McpOAuthScope): boolean {
  return scopeString
    .trim()
    .split(/\s+/)
    .includes(required);
}

function isLoopbackHostname(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  return (
    lower === "localhost" ||
    lower === "127.0.0.1" ||
    lower === "[::1]" ||
    lower === "::1"
  );
}

/**
 * Validates an OAuth 2.1 / RFC 8252 redirect URI for MCP clients:
 * - No fragments (`#...`), no whitespace/control chars, max 2048 chars.
 * - `https://...` allowed for any non-empty hostname.
 * - `http://...` allowed ONLY for loopback (`localhost`, `127.0.0.1`, `[::1]`).
 * - Native custom schemes (e.g. `cursor://`, `vscode://`, `claude://`) allowed except
 *   dangerous schemes (`javascript:`, `data:`, `vbscript:`, `file:`, `blob:`, `about:`).
 */
export function isValidOAuthRedirectUri(value: unknown): value is string {
  if (typeof value !== "string" || value.length === 0 || value.length > 2048) {
    return false;
  }
  if (/[\u0000-\u001f\u007f\s]/.test(value)) {
    return false;
  }
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  if (url.hash) {
    return false;
  }
  const protocol = url.protocol.toLowerCase();
  if (DISALLOWED_CUSTOM_SCHEMES.has(protocol)) {
    return false;
  }
  if (protocol === "https:") {
    return Boolean(url.hostname) && !url.username && !url.password;
  }
  if (protocol === "http:") {
    return isLoopbackHostname(url.hostname) && !url.username && !url.password;
  }
  // Custom native URI scheme (RFC 3986 scheme syntax).
  return /^[a-z][a-z0-9+.-]*:$/.test(protocol);
}

export function isValidPkceCodeChallenge(value: unknown): value is string {
  return typeof value === "string" && PKCE_CHALLENGE_PATTERN.test(value);
}

export function isValidPkceCodeVerifier(value: unknown): value is string {
  return typeof value === "string" && PKCE_VERIFIER_PATTERN.test(value);
}

export async function computePkceS256Challenge(verifier: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier));
  return bytesToBase64Url(new Uint8Array(digest));
}

export async function verifyPkceS256(
  verifier: string,
  expectedChallenge: string,
): Promise<boolean> {
  if (!isValidPkceCodeVerifier(verifier) || !isValidPkceCodeChallenge(expectedChallenge)) {
    return false;
  }
  const computed = await computePkceS256Challenge(verifier);
  return timingSafeEqualString(computed, expectedChallenge);
}
