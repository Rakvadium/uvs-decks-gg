import { NextResponse } from "next/server";
import {
  buildAuthorizationServerMetadata,
  OAUTH_CORS_HEADERS,
  resolveOAuthOrigin,
} from "@/lib/mcp/oauth-server";

export async function GET(request: Request) {
  const origin = resolveOAuthOrigin(request);
  return NextResponse.json(buildAuthorizationServerMetadata(origin), {
    headers: {
      ...OAUTH_CORS_HEADERS,
      "Cache-Control": "public, max-age=300",
    },
  });
}

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: OAUTH_CORS_HEADERS });
}
