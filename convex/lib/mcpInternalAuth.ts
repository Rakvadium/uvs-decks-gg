import { timingSafeEqualString } from "../../shared/mcp-oauth";

export function verifyMcpInternalSecret(provided: unknown): boolean {
  const expected = process.env.MCP_INTERNAL_SECRET?.trim();
  if (!expected || typeof provided !== "string" || provided.length === 0) {
    return false;
  }
  return timingSafeEqualString(provided, expected);
}

export function assertMcpInternalSecretFromRequest(req: Request): void {
  const expected = process.env.MCP_INTERNAL_SECRET?.trim();
  if (!expected) {
    throw new Error("MCP_INTERNAL_SECRET environment variable not set");
  }
  const authHeader = req.headers.get("authorization") ?? "";
  const bearer = authHeader.match(/^Bearer\s+(.+)$/i)?.[1]?.trim() ?? "";
  const fallback = req.headers.get("x-mcp-internal-secret")?.trim() ?? "";
  const provided = bearer || fallback;

  if (!provided || !timingSafeEqualString(provided, expected)) {
    throw new Error("Invalid MCP internal secret");
  }
}
