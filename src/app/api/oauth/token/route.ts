import { NextResponse } from "next/server";
import {
  callConvexMcpInternal,
  extractBasicAuthCredentials,
  OAUTH_CORS_HEADERS,
} from "@/lib/mcp/oauth-server";

type TokenInternalResult =
  | {
      ok: true;
      accessToken: string;
      refreshToken: string;
      tokenType: "Bearer";
      expiresIn: number;
      scope: string;
    }
  | {
      ok: false;
      error: string;
      errorDescription: string;
    };

async function parseTokenParams(request: Request): Promise<Record<string, string> | null> {
  const contentType = request.headers.get("content-type") ?? "";
  if (contentType.includes("application/json")) {
    try {
      const raw = (await request.json()) as unknown;
      if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
      const out: Record<string, string> = {};
      for (const [key, val] of Object.entries(raw as Record<string, unknown>)) {
        if (typeof val === "string") out[key] = val;
      }
      return out;
    } catch {
      return null;
    }
  }

  try {
    const text = await request.text();
    const form = new URLSearchParams(text);
    const out: Record<string, string> = {};
    form.forEach((value, key) => {
      out[key] = value;
    });
    return out;
  } catch {
    return null;
  }
}

export async function POST(request: Request) {
  const params = await parseTokenParams(request);
  if (!params) {
    return NextResponse.json(
      { error: "invalid_request", error_description: "Unable to parse token request body." },
      { status: 400, headers: OAUTH_CORS_HEADERS },
    );
  }

  const basic = extractBasicAuthCredentials(request.headers.get("authorization"));
  const grantType = params.grant_type ?? "";
  const clientId = basic?.clientId ?? params.client_id ?? "";
  const clientSecret = basic?.clientSecret ?? params.client_secret;

  if (!grantType || !clientId) {
    return NextResponse.json(
      {
        error: "invalid_request",
        error_description: "grant_type and client_id are required.",
      },
      { status: 400, headers: OAUTH_CORS_HEADERS },
    );
  }

  try {
    const { data } = await callConvexMcpInternal<TokenInternalResult>(
      "/mcp-internal/oauth/token",
      {
        grantType,
        clientId,
        clientSecret,
        code: params.code,
        redirectUri: params.redirect_uri,
        codeVerifier: params.code_verifier,
        refreshToken: params.refresh_token,
        scope: params.scope,
        resource: params.resource,
      },
    );

    if (!data.ok) {
      const status = data.error === "invalid_client" ? 401 : 400;
      return NextResponse.json(
        { error: data.error, error_description: data.errorDescription },
        {
          status,
          headers: {
            ...OAUTH_CORS_HEADERS,
            "Cache-Control": "no-store",
            Pragma: "no-cache",
          },
        },
      );
    }

    return NextResponse.json(
      {
        access_token: data.accessToken,
        token_type: data.tokenType,
        expires_in: data.expiresIn,
        refresh_token: data.refreshToken,
        scope: data.scope,
      },
      {
        status: 200,
        headers: {
          ...OAUTH_CORS_HEADERS,
          "Cache-Control": "no-store",
          Pragma: "no-cache",
        },
      },
    );
  } catch (error) {
    return NextResponse.json(
      {
        error: "server_error",
        error_description:
          error instanceof Error ? error.message : "OAuth token exchange failed.",
      },
      { status: 500, headers: OAUTH_CORS_HEADERS },
    );
  }
}

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: OAUTH_CORS_HEADERS });
}
