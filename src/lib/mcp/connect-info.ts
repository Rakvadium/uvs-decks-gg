import {
  apexOrigin,
  PRIMARY_ROOT_DOMAIN,
  resolveHost,
  ROOT_DOMAINS,
} from "@shared/hosts";

export interface McpConnectInfo {
  mcpUrl: string;
  claudeCodeCommand: string;
  codexCommand: string;
}

/**
 * Resolves the canonical MCP Streamable HTTP endpoint URL for the current browser host.
 * Always points to the apex host (`https://tcgdecks.gg/api/mcp` or
 * `http://tcgdecks.localhost:8090/api/mcp`) so OAuth 2.1 stays on the central auth host,
 * while standalone hosts (`localhost:8090`) stay on their own origin.
 */
export function resolveMcpEndpointUrl(
  host: string | null | undefined,
  protocol?: string | null,
  roots: readonly string[] = ROOT_DOMAINS,
): string {
  const trimmedHost = host?.trim();
  if (!trimmedHost) {
    return `https://${PRIMARY_ROOT_DOMAIN}/api/mcp`;
  }

  const info = resolveHost(trimmedHost, roots);
  if (info.kind === "apex" || info.kind === "game") {
    return `${apexOrigin(info.root, protocol, info.port)}/api/mcp`;
  }

  const proto = (protocol ?? "").replace(/:$/, "").toLowerCase();
  const safeProto = proto === "http" || proto === "https" ? proto : "https";
  return `${safeProto}://${trimmedHost}/api/mcp`;
}

export function buildMcpConnectInfo(
  host?: string | null,
  protocol?: string | null,
  roots: readonly string[] = ROOT_DOMAINS,
): McpConnectInfo {
  const mcpUrl = resolveMcpEndpointUrl(host, protocol, roots);
  return {
    mcpUrl,
    claudeCodeCommand: `claude mcp add --transport http tcgdecks ${mcpUrl}`,
    codexCommand: `codex mcp add tcgdecks --url ${mcpUrl}`,
  };
}
