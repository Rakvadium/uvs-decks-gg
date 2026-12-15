import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { registerMcpResources } from "./resources";
import { registerAccountTools } from "./tools/account";
import { registerCatalogTools } from "./tools/catalog";
import { registerCollectionTools } from "./tools/collection";
import { registerCommunityTools } from "./tools/community";
import { registerDeckTools } from "./tools/decks";
import { registerFeedbackTools } from "./tools/feedback";
import { registerTeamTools } from "./tools/teams";
import type { McpRequestContext } from "./types";
import { MCP_APP_EXTENSION_ID, MCP_APP_RESOURCE_MIME_TYPE } from "./ui/apps";

export const MCP_SERVER_NAME = "tcgdecks-gg";
export const MCP_SERVER_VERSION = "1.0.0";

export function createTcgDecksMcpServer(ctx: McpRequestContext): McpServer {
  const server = new McpServer(
    {
      name: MCP_SERVER_NAME,
      version: MCP_SERVER_VERSION,
    },
    {
      capabilities: {
        tools: {},
        resources: {},
        extensions: {
          [MCP_APP_EXTENSION_ID]: {
            mimeTypes: [MCP_APP_RESOURCE_MIME_TYPE],
          },
        },
      } as Record<string, unknown>,
      instructions: [
        "You are connected to TCGDecks.gg as an authenticated user.",
        "Free accounts have read-only access (including reading their own decks, stats, collection, teams, and catalog) plus feature_request / submit_feedback.",
        "Pro accounts unlock all write tools (deck editing/creation/import, live app theming, collection updates, team actions, and social actions).",
        "If a write tool returns PRO_SUBSCRIPTION_REQUIRED, inform the user they can upgrade at /billing and NEVER call feature_request for paywalled features.",
        "Card objects returned by search_cards, list_characters, get_deck, get_collection, get_card, and get_cards already include direct public HTTPS imageUrl links—use get_cards for batch lookups by cardIds or names instead of calling get_card in a loop.",
        "Those visual tools also declare MCP App UI views (ui://tcgdecks/card-gallery.html and ui://tcgdecks/deck-viewer.html) so hosts that support MCP Apps automatically render interactive card art inline.",
        "Only call feature_request when the user asks for a genuine capability that TCGDecks.gg does not currently support for any user.",
      ].join(" "),
    },
  );

  registerAccountTools(server, ctx);
  registerCatalogTools(server, ctx);
  registerDeckTools(server, ctx);
  registerCollectionTools(server, ctx);
  registerTeamTools(server, ctx);
  registerCommunityTools(server, ctx);
  registerFeedbackTools(server, ctx);
  registerMcpResources(server, ctx);

  return server;
}
