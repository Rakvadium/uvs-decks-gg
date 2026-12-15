import { NextResponse } from "next/server";
import {
  callConvexMcpInternal,
  extractBasicAuthCredentials,
  OAUTH_CORS_HEADERS,
} from "@/lib/mcp/oauth-server";

export async function POST(request: Request) {
  const contentType = request.headers.get("content-type") ?? "";
  let token = "";
  let bodyClientId: string | undefined;

  if (contentType.includes("application/json")) {
    const raw = (await request.json().catch(() => null)) as Record<string, unknown> | null;
    if (typeof raw?.token === "string") token = raw.token;
    if (typeof raw?.client_id === "string") bodyClientId = raw.client_id;
  } else {
    const text = await request.text().catch(() => "");
    const form = new URLSearchParams(text);
    token = form.get("token") ?? "";
    bodyClientId = form.get("client_id") ?? undefined;
  }

  const basic = extractBasicAuthCredentials(request.headers.get("authorization"));
  const clientId = basic?.clientId ?? bodyClientId;

  if (token) {
    await callConvexMcpInternal<{ revoked: boolean }>("/mcp-internal/oauth/revoke", {
      token,
      clientId,
    }).catch(() => null);
  }

  // Per RFC 7009 §2.2, always respond 200 OK even if the token was unknown or already revoked.
  return new NextResponse(null, {
    status: 200,
    headers: {
      ...OAUTH_CORS_HEADERS,
      "Cache-Control": "no-store",
    },
  });
}

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: OAUTH_CORS_HEADERS });
}
