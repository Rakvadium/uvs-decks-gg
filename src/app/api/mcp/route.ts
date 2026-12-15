import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { ConvexHttpClient } from "convex/browser";
import { NextResponse } from "next/server";
import type { Id } from "../../../../convex/_generated/dataModel";
import {
  mintConvexJwtForMcpToken,
  OAUTH_CORS_HEADERS,
  resolveConvexCloudUrl,
  resolveOAuthOrigin,
  verifyMcpAccessToken,
} from "@/lib/mcp/oauth-server";
import { createTcgDecksMcpServer } from "@/lib/mcp/server";

export const dynamic = "force-dynamic";

const MCP_CORS_HEADERS: Record<string, string> = {
  ...OAUTH_CORS_HEADERS,
  "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
  "Access-Control-Allow-Headers":
    "Authorization, Content-Type, Accept, MCP-Protocol-Version, Mcp-Session-Id",
  "Access-Control-Expose-Headers": "WWW-Authenticate, MCP-Protocol-Version",
};

function unauthorizedResponse(origin: string, error: string, description: string): NextResponse {
  const resourceMetadataUrl = `${origin}/.well-known/oauth-protected-resource/api/mcp`;
  return NextResponse.json(
    { error, error_description: description },
    {
      status: 401,
      headers: {
        ...MCP_CORS_HEADERS,
        "WWW-Authenticate": `Bearer resource_metadata="${resourceMetadataUrl}", error="${error}"`,
        "Cache-Control": "no-store",
      },
    },
  );
}

function withCors(response: Response): Response {
  const headers = new Headers(response.headers);
  for (const [key, value] of Object.entries(MCP_CORS_HEADERS)) {
    if (!headers.has(key)) headers.set(key, value);
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

export async function POST(request: Request) {
  const origin = resolveOAuthOrigin(request);
  const authHeader = request.headers.get("authorization") ?? "";
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  const accessToken = match?.[1]?.trim();

  if (!accessToken) {
    return unauthorizedResponse(
      origin,
      "invalid_token",
      "Authorization Bearer token is required. Connect via OAuth 2.1.",
    );
  }

  let verified;
  try {
    verified = await verifyMcpAccessToken(accessToken);
  } catch (error) {
    return NextResponse.json(
      {
        error: "server_error",
        error_description:
          error instanceof Error ? error.message : "Failed to verify MCP access token.",
      },
      { status: 500, headers: MCP_CORS_HEADERS },
    );
  }

  if (!verified.valid) {
    return unauthorizedResponse(
      origin,
      "invalid_token",
      `Access token rejected (${verified.reason}). Re-authenticate via OAuth 2.1.`,
    );
  }

  if (!verified.entitlement.canUseMcpRead) {
    return NextResponse.json(
      {
        error: "access_denied",
        error_description:
          verified.entitlement.upgradeRequiredReason ??
          "Your account cannot access TCGDecks.gg MCP.",
      },
      { status: 403, headers: MCP_CORS_HEADERS },
    );
  }

  let convexJwt: string;
  try {
    convexJwt = await mintConvexJwtForMcpToken(accessToken);
  } catch (error) {
    return unauthorizedResponse(
      origin,
      "invalid_token",
      error instanceof Error ? error.message : "Could not establish authenticated session.",
    );
  }

  const convex = new ConvexHttpClient(resolveConvexCloudUrl());
  convex.setAuth(convexJwt);

  const server = createTcgDecksMcpServer({
    userId: verified.userId as Id<"users">,
    clientId: verified.clientId,
    clientName: verified.clientName,
    scope: verified.scope,
    origin,
    entitlement: verified.entitlement,
    convex,
  });

  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  });

  // Safe, zero-PII protocol telemetry so Vercel logs show which MCP methods/extensions clients negotiate.
  let rpcSummary: Record<string, unknown> | null = null;
  try {
    const cloned = await request.clone().json();
    if (cloned && typeof cloned === "object") {
      const msg = cloned as Record<string, unknown>;
      const params =
        msg.params && typeof msg.params === "object"
          ? (msg.params as Record<string, unknown>)
          : undefined;
      rpcSummary = {
        method: typeof msg.method === "string" ? msg.method : "unknown",
        ...(typeof params?.name === "string" ? { tool: params.name } : {}),
        ...(typeof params?.uri === "string" ? { uri: params.uri } : {}),
        ...(msg.method === "initialize" && params?.capabilities && typeof params.capabilities === "object"
          ? {
              clientExtensions: Object.keys(
                ((params.capabilities as Record<string, unknown>).extensions as Record<string, unknown>) ?? {},
              ),
              protocolVersion:
                typeof params.protocolVersion === "string" ? params.protocolVersion : undefined,
            }
          : {}),
      };
    }
  } catch {
    // Ignore non-JSON bodies; transport will return the standard JSON-RPC error.
  }

  try {
    await server.connect(transport);
    const response = await transport.handleRequest(request);
    if (rpcSummary) {
      console.info(
        "[mcp]",
        JSON.stringify({
          client: verified.clientName,
          status: response.status,
          ...rpcSummary,
        }),
      );
    }
    return withCors(response);
  } finally {
    await server.close().catch(() => undefined);
  }
}

export async function GET() {
  return NextResponse.json(
    {
      error: "method_not_allowed",
      error_description:
        "Stateless Streamable HTTP MCP server: send JSON-RPC requests via POST /api/mcp.",
    },
    { status: 405, headers: MCP_CORS_HEADERS },
  );
}

export async function DELETE() {
  return new NextResponse(null, { status: 204, headers: MCP_CORS_HEADERS });
}

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: MCP_CORS_HEADERS });
}
