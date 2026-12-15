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
        "Use search_cards and list_characters silently for catalog research (they do not open UI panels); both search_cards and get_deck include full card ability text by default.",
        "For UniVersus decks, the legal main-deck pool includes: (1) normal cards matching the deck's selectedIdentity symbol, (2) attuned cards matching ANY of the starting character's symbols (e.g. attuned:air, attuned:death, or attuned:water for an Air/Death/Water character), and (3) infinity symbol cards. ALWAYS pass forDeckId (or deckIdentity + characterSymbols + format) to search_cards when searching suggestions for a UVS deck—it automatically filters to that symbol pool AND removes rotated/illegal sets and banned cards for the deck's format.",
        "When asked for card suggestions for an active or existing deck, first inspect that deck (get_me -> get_deck) to read its starting character/legends, ability synergies, curve, attack/block zones, and existing cards; recommend specific synergistic cards (explaining why each card's abilities/stats fit, never just matching symbols) and show ONLY the suggested cards in ONE get_cards gallery—do NOT rebuild the full deck unless the user explicitly asks for a full decklist.",
        "When the user explicitly asks you to build or show a complete decklist (e.g. a 60-card deck) before saving, call preview_deck ONCE with setup cards, main/side/reference entries, and quantities so it renders the entire deck in ONE Deck Viewer UI grouped by card type. For saved decks, call get_deck.",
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
