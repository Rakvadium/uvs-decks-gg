import { describe, expect, test } from "bun:test";
import { buildMcpConnectInfo, resolveMcpEndpointUrl } from "../src/lib/mcp/connect-info";

describe("MCP connect URL & client snippets", () => {
  test("resolves game subdomains and apex hosts to canonical apex /api/mcp URL", () => {
    expect(resolveMcpEndpointUrl("uvs.tcgdecks.gg", "https:")).toBe("https://tcgdecks.gg/api/mcp");
    expect(resolveMcpEndpointUrl("cyberpunk.tcgdecks.gg", "https:")).toBe(
      "https://tcgdecks.gg/api/mcp",
    );
    expect(resolveMcpEndpointUrl("tcgdecks.gg", "https:")).toBe("https://tcgdecks.gg/api/mcp");
    expect(resolveMcpEndpointUrl(undefined)).toBe("https://tcgdecks.gg/api/mcp");
  });

  test("preserves local multi-game apex host and port", () => {
    expect(resolveMcpEndpointUrl("uvs.tcgdecks.localhost:8090", "http:")).toBe(
      "http://tcgdecks.localhost:8090/api/mcp",
    );
    expect(resolveMcpEndpointUrl("tcgdecks.localhost:8090", "http:")).toBe(
      "http://tcgdecks.localhost:8090/api/mcp",
    );
  });

  test("keeps standalone localhost hosts on their own origin", () => {
    expect(resolveMcpEndpointUrl("localhost:8090", "http:")).toBe("http://localhost:8090/api/mcp");
  });

  test("builds Claude Code and Codex copyable commands", () => {
    const info = buildMcpConnectInfo("uvs.tcgdecks.gg", "https:");
    expect(info.mcpUrl).toBe("https://tcgdecks.gg/api/mcp");
    expect(info.claudeCodeCommand).toBe(
      "claude mcp add --transport http tcgdecks https://tcgdecks.gg/api/mcp",
    );
    expect(info.codexCommand).toBe("codex mcp add tcgdecks --url https://tcgdecks.gg/api/mcp");
  });
});
