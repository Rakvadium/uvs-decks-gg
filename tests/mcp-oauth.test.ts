import { describe, expect, test } from "bun:test";
import {
  computePkceS256Challenge,
  DEFAULT_MCP_OAUTH_SCOPE,
  generateOpaqueOAuthToken,
  hashOAuthSecret,
  isValidOAuthRedirectUri,
  isValidPkceCodeChallenge,
  isValidPkceCodeVerifier,
  parseAndValidateMcpScope,
  scopeIncludes,
  verifyPkceS256,
} from "../shared/mcp-oauth";
import {
  buildAuthorizationServerMetadata,
  buildProtectedResourceMetadata,
  extractBasicAuthCredentials,
} from "../src/lib/mcp/oauth-server";
import { isApexPath, routeRequest } from "../src/lib/routing/route-request";

describe("shared/mcp-oauth PKCE S256", () => {
  test("verifies a valid RFC 7636 S256 challenge/verifier pair", async () => {
    const verifier = "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk";
    expect(isValidPkceCodeVerifier(verifier)).toBe(true);
    const challenge = await computePkceS256Challenge(verifier);
    expect(isValidPkceCodeChallenge(challenge)).toBe(true);
    // RFC 7636 Appendix B test vector!
    expect(challenge).toBe("E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM");
    expect(await verifyPkceS256(verifier, challenge)).toBe(true);
    expect(await verifyPkceS256(`${verifier}x`, challenge)).toBe(false);
  });

  test("rejects short or malformed verifiers and challenges", async () => {
    expect(isValidPkceCodeVerifier("too-short")).toBe(false);
    expect(isValidPkceCodeChallenge("bad challenge with spaces")).toBe(false);
    expect(await verifyPkceS256("too-short", "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM")).toBe(
      false,
    );
  });

  test("generates prefixed opaque tokens and deterministic SHA-256 hex hashes", async () => {
    const token = generateOpaqueOAuthToken("tcgd_at_");
    expect(token.startsWith("tcgd_at_")).toBe(true);
    expect(token.length).toBe("tcgd_at_".length + 43);
    const h1 = await hashOAuthSecret(token);
    const h2 = await hashOAuthSecret(token);
    expect(h1).toBe(h2);
    expect(h1).toMatch(/^[0-9a-f]{64}$/);
  });
});

describe("shared/mcp-oauth scopes", () => {
  test("defaults empty scope to mcp:read mcp:write and canonicalizes order", () => {
    expect(parseAndValidateMcpScope(undefined)).toBe(DEFAULT_MCP_OAUTH_SCOPE);
    expect(parseAndValidateMcpScope("")).toBe(DEFAULT_MCP_OAUTH_SCOPE);
    expect(parseAndValidateMcpScope("mcp:write mcp:read")).toBe("mcp:read mcp:write");
    expect(parseAndValidateMcpScope("mcp:read")).toBe("mcp:read");
    expect(parseAndValidateMcpScope("mcp:read mcp:read")).toBe("mcp:read");
  });

  test("rejects unknown scopes", () => {
    expect(parseAndValidateMcpScope("admin")).toBeNull();
    expect(parseAndValidateMcpScope("mcp:read mcp:admin")).toBeNull();
  });

  test("scopeIncludes checks exact token membership", () => {
    expect(scopeIncludes("mcp:read mcp:write", "mcp:read")).toBe(true);
    expect(scopeIncludes("mcp:read mcp:write", "mcp:write")).toBe(true);
    expect(scopeIncludes("mcp:read", "mcp:write")).toBe(false);
  });
});

describe("shared/mcp-oauth redirect URI validation", () => {
  test("accepts HTTPS, loopback HTTP, and safe custom client schemes", () => {
    expect(isValidOAuthRedirectUri("https://claude.ai/api/mcp/auth_callback")).toBe(true);
    expect(isValidOAuthRedirectUri("http://localhost:53123/callback")).toBe(true);
    expect(isValidOAuthRedirectUri("http://127.0.0.1:4242/oauth/cb")).toBe(true);
    expect(isValidOAuthRedirectUri("http://[::1]:8080/cb")).toBe(true);
    expect(isValidOAuthRedirectUri("cursor://anysphere.cursor-mcp/oauth/callback")).toBe(true);
    expect(isValidOAuthRedirectUri("vscode://mcp/callback")).toBe(true);
  });

  test("rejects insecure non-loopback HTTP, fragments, userinfo, and dangerous schemes", () => {
    expect(isValidOAuthRedirectUri("http://evil.com/callback")).toBe(false);
    expect(isValidOAuthRedirectUri("https://claude.ai/cb#fragment")).toBe(false);
    expect(isValidOAuthRedirectUri("https://user:pass@claude.ai/cb")).toBe(false);
    expect(isValidOAuthRedirectUri("javascript:alert(1)")).toBe(false);
    expect(isValidOAuthRedirectUri("data:text/html,hi")).toBe(false);
    expect(isValidOAuthRedirectUri("file:///etc/passwd")).toBe(false);
    expect(isValidOAuthRedirectUri("/relative/path")).toBe(false);
  });
});

describe("OAuth 2.1 metadata, Basic auth & apex routing", () => {
  test("builds RFC 9728 and RFC 8414 metadata documents", () => {
    const resource = buildProtectedResourceMetadata("https://tcgdecks.gg");
    expect(resource.resource).toBe("https://tcgdecks.gg/api/mcp");
    expect(resource.authorization_servers).toEqual(["https://tcgdecks.gg"]);

    const asMeta = buildAuthorizationServerMetadata("https://tcgdecks.gg");
    expect(asMeta.issuer).toBe("https://tcgdecks.gg");
    expect(asMeta.authorization_endpoint).toBe("https://tcgdecks.gg/oauth/authorize");
    expect(asMeta.token_endpoint).toBe("https://tcgdecks.gg/api/oauth/token");
    expect(asMeta.registration_endpoint).toBe("https://tcgdecks.gg/api/oauth/register");
    expect(asMeta.code_challenge_methods_supported).toEqual(["S256"]);
  });

  test("extracts HTTP Basic client credentials", () => {
    const encoded = Buffer.from("tcgd_cid_abc:tcgd_cs_xyz").toString("base64");
    expect(extractBasicAuthCredentials(`Basic ${encoded}`)).toEqual({
      clientId: "tcgd_cid_abc",
      clientSecret: "tcgd_cs_xyz",
    });
    expect(extractBasicAuthCredentials("Bearer abc")).toBeNull();
  });

  test("keeps /oauth/authorize on the apex host", () => {
    expect(isApexPath("/oauth/authorize")).toBe(true);
    const decision = routeRequest({
      host: "tcgdecks.gg",
      pathname: "/oauth/authorize",
      search: "?client_id=abc",
    });
    expect(decision.type).toBe("next");
  });
});
