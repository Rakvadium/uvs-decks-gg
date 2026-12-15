import { getAuthUserId } from "@convex-dev/auth/server";
import { v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import {
  internalMutation,
  internalQuery,
  mutation,
  query,
  type QueryCtx,
} from "./_generated/server";
import { effectiveAccountStatus } from "./lib/accountStatus";
import { resolveMcpEntitlement } from "./lib/billingEntitlements";
import { mcpEntitlementValidator } from "./validators";
import {
  generateOpaqueOAuthToken,
  hashOAuthSecret,
  isValidOAuthRedirectUri,
  isValidPkceCodeChallenge,
  OAUTH_ACCESS_TOKEN_TTL_MS,
  OAUTH_ACCESS_TOKEN_TTL_SECONDS,
  OAUTH_AUTH_CODE_TTL_MS,
  OAUTH_REFRESH_TOKEN_TTL_MS,
  parseAndValidateMcpScope,
  timingSafeEqualString,
  verifyPkceS256,
} from "../shared/mcp-oauth";

const LAST_USED_TOUCH_INTERVAL_MS = 60_000;
const MAX_CLIENT_NAME_LENGTH = 120;
const MAX_REDIRECT_URIS = 10;

async function verifyClientCredentials(
  ctx: Pick<QueryCtx, "db">,
  clientId: string,
  clientSecret?: string,
): Promise<{ ok: true; client: Doc<"oauthClients"> } | { ok: false; error: string }> {
  const client = await ctx.db
    .query("oauthClients")
    .withIndex("by_clientId", (q) => q.eq("clientId", clientId))
    .unique();
  if (!client) {
    return { ok: false, error: "invalid_client" };
  }
  if (client.clientSecretHash) {
    if (!clientSecret) {
      return { ok: false, error: "invalid_client" };
    }
    const providedHash = await hashOAuthSecret(clientSecret);
    if (!timingSafeEqualString(providedHash, client.clientSecretHash)) {
      return { ok: false, error: "invalid_client" };
    }
  }
  return { ok: true, client };
}

/** Public query used by `/oauth/authorize` to render the consent screen. */
export const getClientForConsent = query({
  args: { clientId: v.string() },
  returns: v.union(
    v.null(),
    v.object({
      clientId: v.string(),
      clientName: v.string(),
      redirectUris: v.array(v.string()),
    }),
  ),
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) return null;

    const client = await ctx.db
      .query("oauthClients")
      .withIndex("by_clientId", (q) => q.eq("clientId", args.clientId))
      .unique();
    if (!client) return null;

    return {
      clientId: client.clientId,
      clientName: client.clientName,
      redirectUris: client.redirectUris,
    };
  },
});

/** Called by the signed-in user on `/oauth/authorize` when clicking "Approve & Connect". */
export const approveAuthorization = mutation({
  args: {
    clientId: v.string(),
    redirectUri: v.string(),
    codeChallenge: v.string(),
    codeChallengeMethod: v.literal("S256"),
    scope: v.optional(v.string()),
    resource: v.optional(v.string()),
  },
  returns: v.object({
    code: v.string(),
    scope: v.string(),
  }),
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) {
      throw new Error("Sign in required to authorize an MCP client.");
    }
    const user = await ctx.db.get(userId);
    if (!user) {
      throw new Error("User account not found.");
    }
    const now = Date.now();
    const status = effectiveAccountStatus(user, now);
    if (status === "banned" || status === "suspended") {
      throw new Error("Your account is not active and cannot connect MCP clients.");
    }

    const client = await ctx.db
      .query("oauthClients")
      .withIndex("by_clientId", (q) => q.eq("clientId", args.clientId))
      .unique();
    if (!client) {
      throw new Error("Unknown OAuth client.");
    }
    if (!client.redirectUris.includes(args.redirectUri)) {
      throw new Error("Redirect URI does not match this registered client.");
    }
    if (!isValidPkceCodeChallenge(args.codeChallenge)) {
      throw new Error("Invalid PKCE code_challenge.");
    }

    const normalizedScope = parseAndValidateMcpScope(args.scope);
    if (!normalizedScope) {
      throw new Error("Invalid OAuth scope requested.");
    }

    const code = generateOpaqueOAuthToken("tcgd_ac_", 32);
    const codeHash = await hashOAuthSecret(code);

    await ctx.db.insert("oauthAuthCodes", {
      codeHash,
      clientId: client.clientId,
      userId,
      redirectUri: args.redirectUri,
      codeChallenge: args.codeChallenge,
      codeChallengeMethod: "S256",
      scope: normalizedScope,
      resource: args.resource?.trim() || undefined,
      expiresAt: now + OAUTH_AUTH_CODE_TTL_MS,
    });

    await ctx.db.patch(client._id, { lastUsedAt: now });

    return { code, scope: normalizedScope };
  },
});

/** Lists active (non-revoked, non-expired) OAuth MCP connections for the current user. */
export const listMyConnectedApps = query({
  args: {},
  returns: v.array(
    v.object({
      _id: v.id("oauthTokens"),
      clientId: v.string(),
      clientName: v.string(),
      scope: v.string(),
      createdAt: v.number(),
      lastUsedAt: v.optional(v.number()),
      accessExpiresAt: v.number(),
      refreshExpiresAt: v.optional(v.number()),
    }),
  ),
  handler: async (ctx) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) return [];

    const now = Date.now();
    const rows = await ctx.db
      .query("oauthTokens")
      .withIndex("by_user", (q) => q.eq("userId", userId))
      .collect();

    return rows
      .filter((row) => {
        if (row.revokedAt !== undefined) return false;
        const lifetimeEnd = row.refreshExpiresAt ?? row.accessExpiresAt;
        return lifetimeEnd > now;
      })
      .sort((a, b) => (b.lastUsedAt ?? b.createdAt) - (a.lastUsedAt ?? a.createdAt))
      .map((row) => ({
        _id: row._id,
        clientId: row.clientId,
        clientName: row.clientName,
        scope: row.scope,
        createdAt: row.createdAt,
        lastUsedAt: row.lastUsedAt,
        accessExpiresAt: row.accessExpiresAt,
        refreshExpiresAt: row.refreshExpiresAt,
      }));
  },
});

export const revokeMyToken = mutation({
  args: { tokenId: v.id("oauthTokens") },
  returns: v.null(),
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) throw new Error("Not authenticated");

    const row = await ctx.db.get(args.tokenId);
    if (!row || row.userId !== userId) {
      return null;
    }
    if (row.revokedAt === undefined) {
      await ctx.db.patch(row._id, { revokedAt: Date.now() });
    }
    return null;
  },
});

export const revokeAllMyTokens = mutation({
  args: {},
  returns: v.number(),
  handler: async (ctx) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) throw new Error("Not authenticated");

    const now = Date.now();
    const rows = await ctx.db
      .query("oauthTokens")
      .withIndex("by_user", (q) => q.eq("userId", userId))
      .collect();

    let count = 0;
    for (const row of rows) {
      if (row.revokedAt === undefined) {
        await ctx.db.patch(row._id, { revokedAt: now });
        count += 1;
      }
    }
    return count;
  },
});

/** Dynamic Client Registration (RFC 7591), invoked via MCP_INTERNAL_SECRET HTTP endpoint. */
export const registerClientInternal = internalMutation({
  args: {
    clientName: v.string(),
    redirectUris: v.array(v.string()),
    grantTypes: v.optional(v.array(v.string())),
    responseTypes: v.optional(v.array(v.string())),
    tokenEndpointAuthMethod: v.optional(v.string()),
  },
  returns: v.union(
    v.object({
      ok: v.literal(true),
      clientId: v.string(),
      clientSecret: v.optional(v.string()),
      clientName: v.string(),
      redirectUris: v.array(v.string()),
      grantTypes: v.array(v.string()),
      responseTypes: v.array(v.string()),
      tokenEndpointAuthMethod: v.string(),
      clientIdIssuedAt: v.number(),
    }),
    v.object({
      ok: v.literal(false),
      error: v.string(),
      errorDescription: v.string(),
    }),
  ),
  handler: async (ctx, args) => {
    const clientName = args.clientName.trim().slice(0, MAX_CLIENT_NAME_LENGTH);
    if (!clientName) {
      return {
        ok: false as const,
        error: "invalid_client_metadata",
        errorDescription: "client_name must be a non-empty string.",
      };
    }

    const uniqueRedirects = Array.from(new Set(args.redirectUris.map((u) => u.trim())));
    if (uniqueRedirects.length === 0 || uniqueRedirects.length > MAX_REDIRECT_URIS) {
      return {
        ok: false as const,
        error: "invalid_redirect_uri",
        errorDescription: `Provide between 1 and ${MAX_REDIRECT_URIS} redirect_uris.`,
      };
    }
    for (const uri of uniqueRedirects) {
      if (!isValidOAuthRedirectUri(uri)) {
        return {
          ok: false as const,
          error: "invalid_redirect_uri",
          errorDescription: `Invalid redirect_uri: ${uri}`,
        };
      }
    }

    const authMethod = args.tokenEndpointAuthMethod ?? "none";
    if (
      authMethod !== "none" &&
      authMethod !== "client_secret_post" &&
      authMethod !== "client_secret_basic"
    ) {
      return {
        ok: false as const,
        error: "invalid_client_metadata",
        errorDescription: `Unsupported token_endpoint_auth_method: ${authMethod}`,
      };
    }

    const grantTypes =
      args.grantTypes && args.grantTypes.length > 0
        ? args.grantTypes
        : ["authorization_code", "refresh_token"];
    const responseTypes =
      args.responseTypes && args.responseTypes.length > 0 ? args.responseTypes : ["code"];

    const now = Date.now();
    const clientId = generateOpaqueOAuthToken("tcgd_cid_", 24);
    let clientSecret: string | undefined;
    let clientSecretHash: string | undefined;
    if (authMethod !== "none") {
      clientSecret = generateOpaqueOAuthToken("tcgd_cs_", 32);
      clientSecretHash = await hashOAuthSecret(clientSecret);
    }

    await ctx.db.insert("oauthClients", {
      clientId,
      clientSecretHash,
      clientName,
      redirectUris: uniqueRedirects,
      grantTypes,
      responseTypes,
      tokenEndpointAuthMethod: authMethod,
      createdAt: now,
    });

    return {
      ok: true as const,
      clientId,
      clientSecret,
      clientName,
      redirectUris: uniqueRedirects,
      grantTypes,
      responseTypes,
      tokenEndpointAuthMethod: authMethod,
      clientIdIssuedAt: Math.floor(now / 1000),
    };
  },
});

const tokenResponseValidator = v.union(
  v.object({
    ok: v.literal(true),
    accessToken: v.string(),
    refreshToken: v.string(),
    tokenType: v.literal("Bearer"),
    expiresIn: v.number(),
    scope: v.string(),
  }),
  v.object({
    ok: v.literal(false),
    error: v.string(),
    errorDescription: v.string(),
  }),
);

/** Exchanges an authorization code + PKCE `code_verifier` for access + refresh tokens. */
export const exchangeAuthCodeInternal = internalMutation({
  args: {
    code: v.string(),
    clientId: v.string(),
    redirectUri: v.string(),
    codeVerifier: v.string(),
    clientSecret: v.optional(v.string()),
    resource: v.optional(v.string()),
  },
  returns: tokenResponseValidator,
  handler: async (ctx, args) => {
    const clientCheck = await verifyClientCredentials(ctx, args.clientId, args.clientSecret);
    if (!clientCheck.ok) {
      return {
        ok: false as const,
        error: "invalid_client",
        errorDescription: "Unknown client or invalid client credentials.",
      };
    }

    const codeHash = await hashOAuthSecret(args.code);
    const codeRow = await ctx.db
      .query("oauthAuthCodes")
      .withIndex("by_codeHash", (q) => q.eq("codeHash", codeHash))
      .unique();

    const now = Date.now();
    if (!codeRow || codeRow.usedAt !== undefined || codeRow.expiresAt <= now) {
      return {
        ok: false as const,
        error: "invalid_grant",
        errorDescription: "Authorization code is invalid, already used, or expired.",
      };
    }

    // Mark used immediately to prevent replay even on failed verification.
    await ctx.db.patch(codeRow._id, { usedAt: now });

    if (codeRow.clientId !== args.clientId || codeRow.redirectUri !== args.redirectUri) {
      return {
        ok: false as const,
        error: "invalid_grant",
        errorDescription: "Authorization code client_id or redirect_uri mismatch.",
      };
    }

    const pkceValid = await verifyPkceS256(args.codeVerifier, codeRow.codeChallenge);
    if (!pkceValid) {
      return {
        ok: false as const,
        error: "invalid_grant",
        errorDescription: "PKCE code_verifier verification failed.",
      };
    }

    const user = await ctx.db.get(codeRow.userId);
    if (!user) {
      return {
        ok: false as const,
        error: "invalid_grant",
        errorDescription: "User account no longer exists.",
      };
    }
    const accountStatus = effectiveAccountStatus(user, now);
    if (accountStatus === "banned" || accountStatus === "suspended") {
      return {
        ok: false as const,
        error: "access_denied",
        errorDescription: "User account is not active.",
      };
    }

    const accessToken = generateOpaqueOAuthToken("tcgd_at_", 32);
    const refreshToken = generateOpaqueOAuthToken("tcgd_rt_", 32);

    await ctx.db.insert("oauthTokens", {
      accessTokenHash: await hashOAuthSecret(accessToken),
      refreshTokenHash: await hashOAuthSecret(refreshToken),
      clientId: clientCheck.client.clientId,
      clientName: clientCheck.client.clientName,
      userId: codeRow.userId,
      scope: codeRow.scope,
      resource: args.resource?.trim() || codeRow.resource,
      accessExpiresAt: now + OAUTH_ACCESS_TOKEN_TTL_MS,
      refreshExpiresAt: now + OAUTH_REFRESH_TOKEN_TTL_MS,
      createdAt: now,
      lastUsedAt: now,
    });

    await ctx.db.patch(clientCheck.client._id, { lastUsedAt: now });

    return {
      ok: true as const,
      accessToken,
      refreshToken,
      tokenType: "Bearer" as const,
      expiresIn: OAUTH_ACCESS_TOKEN_TTL_SECONDS,
      scope: codeRow.scope,
    };
  },
});

/** Rotates an OAuth refresh token for a fresh access + refresh token pair. */
export const refreshAccessTokenInternal = internalMutation({
  args: {
    refreshToken: v.string(),
    clientId: v.string(),
    clientSecret: v.optional(v.string()),
    scope: v.optional(v.string()),
  },
  returns: tokenResponseValidator,
  handler: async (ctx, args) => {
    const clientCheck = await verifyClientCredentials(ctx, args.clientId, args.clientSecret);
    if (!clientCheck.ok) {
      return {
        ok: false as const,
        error: "invalid_client",
        errorDescription: "Unknown client or invalid client credentials.",
      };
    }

    const refreshHash = await hashOAuthSecret(args.refreshToken);
    const tokenRow = await ctx.db
      .query("oauthTokens")
      .withIndex("by_refreshTokenHash", (q) => q.eq("refreshTokenHash", refreshHash))
      .unique();

    const now = Date.now();
    if (
      !tokenRow ||
      tokenRow.revokedAt !== undefined ||
      tokenRow.clientId !== args.clientId ||
      (tokenRow.refreshExpiresAt !== undefined && tokenRow.refreshExpiresAt <= now)
    ) {
      return {
        ok: false as const,
        error: "invalid_grant",
        errorDescription: "Refresh token is invalid, revoked, or expired.",
      };
    }

    let nextScope = tokenRow.scope;
    if (args.scope && args.scope.trim().length > 0) {
      const requested = parseAndValidateMcpScope(args.scope);
      const grantedSet = new Set(tokenRow.scope.split(/\s+/));
      if (!requested || !requested.split(/\s+/).every((s) => grantedSet.has(s))) {
        return {
          ok: false as const,
          error: "invalid_scope",
          errorDescription: "Requested scope exceeds the original grant.",
        };
      }
      nextScope = requested;
    }

    const user = await ctx.db.get(tokenRow.userId);
    if (!user) {
      return {
        ok: false as const,
        error: "invalid_grant",
        errorDescription: "User account no longer exists.",
      };
    }
    const accountStatus = effectiveAccountStatus(user, now);
    if (accountStatus === "banned" || accountStatus === "suspended") {
      return {
        ok: false as const,
        error: "access_denied",
        errorDescription: "User account is not active.",
      };
    }

    const nextAccessToken = generateOpaqueOAuthToken("tcgd_at_", 32);
    const nextRefreshToken = generateOpaqueOAuthToken("tcgd_rt_", 32);

    await ctx.db.patch(tokenRow._id, {
      accessTokenHash: await hashOAuthSecret(nextAccessToken),
      refreshTokenHash: await hashOAuthSecret(nextRefreshToken),
      scope: nextScope,
      accessExpiresAt: now + OAUTH_ACCESS_TOKEN_TTL_MS,
      refreshExpiresAt: now + OAUTH_REFRESH_TOKEN_TTL_MS,
      lastUsedAt: now,
    });

    return {
      ok: true as const,
      accessToken: nextAccessToken,
      refreshToken: nextRefreshToken,
      tokenType: "Bearer" as const,
      expiresIn: OAUTH_ACCESS_TOKEN_TTL_SECONDS,
      scope: nextScope,
    };
  },
});

/** RFC 7009 token revocation (idempotent). */
export const revokeTokenInternal = internalMutation({
  args: {
    token: v.string(),
    clientId: v.optional(v.string()),
  },
  returns: v.object({ revoked: v.boolean() }),
  handler: async (ctx, args) => {
    const hash = await hashOAuthSecret(args.token);
    const byAccess = await ctx.db
      .query("oauthTokens")
      .withIndex("by_accessTokenHash", (q) => q.eq("accessTokenHash", hash))
      .unique();
    const row =
      byAccess ??
      (await ctx.db
        .query("oauthTokens")
        .withIndex("by_refreshTokenHash", (q) => q.eq("refreshTokenHash", hash))
        .unique());

    if (!row) return { revoked: false };
    if (args.clientId && row.clientId !== args.clientId) {
      return { revoked: false };
    }
    if (row.revokedAt === undefined) {
      await ctx.db.patch(row._id, { revokedAt: Date.now() });
    }
    return { revoked: true };
  },
});

/**
 * Verifies an MCP Bearer access token and returns the user's live subscription entitlement.
 * Called on every `/api/mcp` request via `MCP_INTERNAL_SECRET`.
 */
export const verifyAccessTokenInternal = internalMutation({
  args: { accessToken: v.string() },
  returns: v.union(
    v.object({
      valid: v.literal(true),
      userId: v.id("users"),
      clientId: v.string(),
      clientName: v.string(),
      scope: v.string(),
      resource: v.optional(v.string()),
      entitlement: mcpEntitlementValidator,
    }),
    v.object({
      valid: v.literal(false),
      reason: v.string(),
    }),
  ),
  handler: async (ctx, args) => {
    const hash = await hashOAuthSecret(args.accessToken);
    const row = await ctx.db
      .query("oauthTokens")
      .withIndex("by_accessTokenHash", (q) => q.eq("accessTokenHash", hash))
      .unique();

    const now = Date.now();
    if (!row) return { valid: false as const, reason: "invalid_token" };
    if (row.revokedAt !== undefined) return { valid: false as const, reason: "token_revoked" };
    if (row.accessExpiresAt <= now) return { valid: false as const, reason: "token_expired" };

    const user = await ctx.db.get(row.userId);
    if (!user) return { valid: false as const, reason: "user_not_found" };

    const sub = await ctx.db
      .query("subscriptions")
      .withIndex("by_user", (q) => q.eq("userId", row.userId))
      .first();

    const accountStatus = effectiveAccountStatus(user, now);
    const entitlement = resolveMcpEntitlement(sub, accountStatus, now);

    if (row.lastUsedAt === undefined || now - row.lastUsedAt >= LAST_USED_TOUCH_INTERVAL_MS) {
      await ctx.db.patch(row._id, { lastUsedAt: now });
    }

    return {
      valid: true as const,
      userId: row.userId,
      clientId: row.clientId,
      clientName: row.clientName,
      scope: row.scope,
      resource: row.resource,
      entitlement,
    };
  },
});

/**
 * Read-only query used by `mcpBridgeProvider` in `convex/auth.ts` to mint a short-lived
 * `@convex-dev/auth` JWT for a verified MCP access token.
 */
export const verifyAccessTokenForBridge = internalQuery({
  args: { accessTokenHash: v.string() },
  returns: v.union(v.id("users"), v.null()),
  handler: async (ctx, args): Promise<Id<"users"> | null> => {
    const row = await ctx.db
      .query("oauthTokens")
      .withIndex("by_accessTokenHash", (q) => q.eq("accessTokenHash", args.accessTokenHash))
      .unique();

    const now = Date.now();
    if (!row || row.revokedAt !== undefined || row.accessExpiresAt <= now) {
      return null;
    }

    const user = await ctx.db.get(row.userId);
    if (!user) return null;

    const accountStatus = effectiveAccountStatus(user, now);
    if (accountStatus === "banned" || accountStatus === "suspended") {
      return null;
    }
    return row.userId;
  },
});

/** Periodic cleanup of expired OAuth authorization codes. */
export const cleanupExpiredAuthCodes = internalMutation({
  args: {},
  returns: v.number(),
  handler: async (ctx) => {
    const now = Date.now();
    const expired = await ctx.db
      .query("oauthAuthCodes")
      .withIndex("by_expiresAt", (q) => q.lte("expiresAt", now))
      .take(200);
    for (const row of expired) {
      await ctx.db.delete(row._id);
    }
    return expired.length;
  },
});
