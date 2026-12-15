import { NextResponse } from "next/server";
import {
  buildProtectedResourceMetadata,
  OAUTH_CORS_HEADERS,
  resolveOAuthOrigin,
} from "@/lib/mcp/oauth-server";

/**
 * RFC 9728 path-scoped discovery URL (`/.well-known/oauth-protected-resource/api/mcp`)
 * checked first by modern MCP clients connecting to `/api/mcp`.
 */
export async function GET(request: Request) {
  const origin = resolveOAuthOrigin(request);
  return NextResponse.json(buildProtectedResourceMetadata(origin), {
    headers: {
      ...OAUTH_CORS_HEADERS,
      "Cache-Control": "public, max-age=300",
    },
  });
}

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: OAUTH_CORS_HEADERS });
}
