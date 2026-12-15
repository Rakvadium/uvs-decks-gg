import { NextResponse } from "next/server";
import {
  callConvexMcpInternal,
  OAUTH_CORS_HEADERS,
} from "@/lib/mcp/oauth-server";

type RegisterInternalResult =
  | {
      ok: true;
      clientId: string;
      clientSecret?: string;
      clientName: string;
      redirectUris: string[];
      grantTypes: string[];
      responseTypes: string[];
      tokenEndpointAuthMethod: string;
      clientIdIssuedAt: number;
    }
  | {
      ok: false;
      error: string;
      errorDescription: string;
    };

export async function POST(request: Request) {
  let body: Record<string, unknown>;
  try {
    const raw = (await request.json()) as unknown;
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
      return NextResponse.json(
        { error: "invalid_client_metadata", error_description: "JSON object required." },
        { status: 400, headers: OAUTH_CORS_HEADERS },
      );
    }
    body = raw as Record<string, unknown>;
  } catch {
    return NextResponse.json(
      { error: "invalid_client_metadata", error_description: "Invalid JSON payload." },
      { status: 400, headers: OAUTH_CORS_HEADERS },
    );
  }

  const clientName =
    typeof body.client_name === "string" && body.client_name.trim().length > 0
      ? body.client_name.trim()
      : "MCP Client";
  const redirectUris = Array.isArray(body.redirect_uris)
    ? body.redirect_uris.filter((u): u is string => typeof u === "string")
    : [];
  const grantTypes = Array.isArray(body.grant_types)
    ? body.grant_types.filter((g): g is string => typeof g === "string")
    : undefined;
  const responseTypes = Array.isArray(body.response_types)
    ? body.response_types.filter((r): r is string => typeof r === "string")
    : undefined;
  const tokenEndpointAuthMethod =
    typeof body.token_endpoint_auth_method === "string"
      ? body.token_endpoint_auth_method
      : "none";

  try {
    const { data } = await callConvexMcpInternal<RegisterInternalResult>(
      "/mcp-internal/oauth/register",
      {
        clientName,
        redirectUris,
        grantTypes,
        responseTypes,
        tokenEndpointAuthMethod,
      },
    );

    if (!data.ok) {
      return NextResponse.json(
        { error: data.error, error_description: data.errorDescription },
        { status: 400, headers: OAUTH_CORS_HEADERS },
      );
    }

    return NextResponse.json(
      {
        client_id: data.clientId,
        ...(data.clientSecret
          ? { client_secret: data.clientSecret, client_secret_expires_at: 0 }
          : {}),
        client_id_issued_at: data.clientIdIssuedAt,
        client_name: data.clientName,
        redirect_uris: data.redirectUris,
        grant_types: data.grantTypes,
        response_types: data.responseTypes,
        token_endpoint_auth_method: data.tokenEndpointAuthMethod,
      },
      {
        status: 201,
        headers: {
          ...OAUTH_CORS_HEADERS,
          "Cache-Control": "no-store",
        },
      },
    );
  } catch (error) {
    return NextResponse.json(
      {
        error: "server_error",
        error_description:
          error instanceof Error ? error.message : "OAuth client registration failed.",
      },
      { status: 500, headers: OAUTH_CORS_HEADERS },
    );
  }
}

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: OAUTH_CORS_HEADERS });
}
