import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { httpAction } from "./_generated/server";
import { jsonError, jsonOk } from "./lib/adminApiAuth";
import { assertMcpInternalSecretFromRequest } from "./lib/mcpInternalAuth";

async function parseProtectedJsonBody(req: Request): Promise<Record<string, unknown> | Response> {
  try {
    assertMcpInternalSecretFromRequest(req);
  } catch (err) {
    return jsonError(401, err instanceof Error ? err.message : "Unauthorized");
  }
  try {
    const body = (await req.json()) as unknown;
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return jsonError(400, "JSON object body required");
    }
    return body as Record<string, unknown>;
  } catch {
    return jsonError(400, "Invalid JSON payload");
  }
}

export const registerOAuthClient = httpAction(async (ctx, req) => {
  const body = await parseProtectedJsonBody(req);
  if (body instanceof Response) return body;

  const clientName = typeof body.clientName === "string" ? body.clientName : "";
  const redirectUris = Array.isArray(body.redirectUris)
    ? body.redirectUris.filter((u): u is string => typeof u === "string")
    : [];
  const grantTypes = Array.isArray(body.grantTypes)
    ? body.grantTypes.filter((g): g is string => typeof g === "string")
    : undefined;
  const responseTypes = Array.isArray(body.responseTypes)
    ? body.responseTypes.filter((r): r is string => typeof r === "string")
    : undefined;
  const tokenEndpointAuthMethod =
    typeof body.tokenEndpointAuthMethod === "string"
      ? body.tokenEndpointAuthMethod
      : undefined;

  const result = await ctx.runMutation(internal.mcpOAuth.registerClientInternal, {
    clientName,
    redirectUris,
    grantTypes,
    responseTypes,
    tokenEndpointAuthMethod,
  });
  return jsonOk(result, result.ok ? 201 : 400);
});

export const oauthTokenExchange = httpAction(async (ctx, req) => {
  const body = await parseProtectedJsonBody(req);
  if (body instanceof Response) return body;

  const grantType = typeof body.grantType === "string" ? body.grantType : "";
  const clientId = typeof body.clientId === "string" ? body.clientId : "";
  const clientSecret =
    typeof body.clientSecret === "string" ? body.clientSecret : undefined;

  if (grantType === "authorization_code") {
    const result = await ctx.runMutation(internal.mcpOAuth.exchangeAuthCodeInternal, {
      code: typeof body.code === "string" ? body.code : "",
      clientId,
      redirectUri: typeof body.redirectUri === "string" ? body.redirectUri : "",
      codeVerifier: typeof body.codeVerifier === "string" ? body.codeVerifier : "",
      clientSecret,
      resource: typeof body.resource === "string" ? body.resource : undefined,
    });
    return jsonOk(result, result.ok ? 200 : 400);
  }

  if (grantType === "refresh_token") {
    const result = await ctx.runMutation(internal.mcpOAuth.refreshAccessTokenInternal, {
      refreshToken: typeof body.refreshToken === "string" ? body.refreshToken : "",
      clientId,
      clientSecret,
      scope: typeof body.scope === "string" ? body.scope : undefined,
    });
    return jsonOk(result, result.ok ? 200 : 400);
  }

  return jsonOk(
    {
      ok: false,
      error: "unsupported_grant_type",
      errorDescription: `Unsupported grant_type: ${grantType}`,
    },
    400,
  );
});

export const oauthRevokeToken = httpAction(async (ctx, req) => {
  const body = await parseProtectedJsonBody(req);
  if (body instanceof Response) return body;

  const token = typeof body.token === "string" ? body.token : "";
  const clientId = typeof body.clientId === "string" ? body.clientId : undefined;
  if (!token) {
    return jsonOk({ revoked: false });
  }

  const result = await ctx.runMutation(internal.mcpOAuth.revokeTokenInternal, {
    token,
    clientId,
  });
  return jsonOk(result);
});

export const oauthVerifyAccessToken = httpAction(async (ctx, req) => {
  const body = await parseProtectedJsonBody(req);
  if (body instanceof Response) return body;

  const accessToken = typeof body.accessToken === "string" ? body.accessToken : "";
  if (!accessToken) {
    return jsonOk({ valid: false, reason: "missing_token" }, 401);
  }

  const result = await ctx.runMutation(internal.mcpOAuth.verifyAccessTokenInternal, {
    accessToken,
  });
  return jsonOk(result, result.valid ? 200 : 401);
});

export const mcpConsumeRateLimit = httpAction(async (ctx, req) => {
  const body = await parseProtectedJsonBody(req);
  if (body instanceof Response) return body;

  const kind = body.kind;
  const userId = typeof body.userId === "string" ? body.userId : "";
  if (
    (kind !== "read" && kind !== "write" && kind !== "feature_request") ||
    !userId
  ) {
    return jsonError(400, "Invalid kind or userId");
  }

  const result = await ctx.runMutation(internal.rateLimit.consumeMcpRateLimit, {
    kind,
    userId: userId as Id<"users">,
  });
  return jsonOk(result, result.ok ? 200 : 429);
});
