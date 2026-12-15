import { ResourceTemplate, type McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";
import { GAME_IDS, isGameId } from "@shared/games/types";
import { getSharedGameModule } from "@shared/games/registry";
import { getSearchSyntaxHelp } from "@/lib/search-syntax";
import {
  CHROME_VARIANT_VALUES,
  COLOR_PRESET_VALUES,
} from "@/lib/theme/appearance-types";
import { checkToolAccess, type McpRequestContext } from "./types";
import {
  buildMcpAppResourceMeta,
  CARD_GALLERY_APP_URI,
  DECK_VIEWER_APP_URI,
  MCP_APP_RESOURCE_MIME_TYPE,
  renderCardGalleryAppHtml,
  renderDeckViewerAppHtml,
} from "./ui/apps";

export function registerMcpResources(server: McpServer, ctx: McpRequestContext): void {
  server.registerResource(
    "games",
    "tcgdecks://games",
    {
      title: "Supported Games & Feature Manifests",
      description: "Supported TCGDecks.gg game IDs and enabled features per game.",
      mimeType: "application/json",
    },
    async (uri) => {
      const games = GAME_IDS.map((id) => {
        const mod = getSharedGameModule(id);
        return {
          id,
          features: mod.features,
          cardTypeOrder: mod.deck.cardTypeOrder,
          sideboardLimit: mod.deck.sideboardLimit,
        };
      });
      return {
        contents: [
          {
            uri: uri.href,
            mimeType: "application/json",
            text: JSON.stringify({ games }, null, 2),
          },
        ],
      };
    },
  );

  server.registerResource(
    "search-syntax",
    "tcgdecks://search-syntax",
    {
      title: "Card Search Syntax Reference",
      description: "All supported Scryfall-like card search operators and examples.",
      mimeType: "application/json",
    },
    async (uri) => ({
      contents: [
        {
          uri: uri.href,
          mimeType: "application/json",
          text: JSON.stringify({ operators: getSearchSyntaxHelp() }, null, 2),
        },
      ],
    }),
  );

  server.registerResource(
    "appearance-options",
    "tcgdecks://appearance-options",
    {
      title: "App Appearance & Theming Options",
      description: "Valid theme modes, chrome variants, and built-in color presets.",
      mimeType: "application/json",
    },
    async (uri) => ({
      contents: [
        {
          uri: uri.href,
          mimeType: "application/json",
          text: JSON.stringify(
            {
              themes: ["light", "dark", "system"],
              chromeVariants: [...CHROME_VARIANT_VALUES],
              colorPresets: [...COLOR_PRESET_VALUES],
              customColorFormat: "#RRGGBB or #RRGGBBAA",
            },
            null,
            2,
          ),
        },
      ],
    }),
  );

  server.registerResource(
    "deck",
    new ResourceTemplate("tcgdecks://deck/{game}/{deckId}", { list: undefined }),
    {
      title: "Deck Snapshot",
      description: "Direct JSON snapshot of an accessible deck by game and deckId.",
      mimeType: "application/json",
    },
    async (uri, variables) => {
      const blocked = await checkToolAccess(ctx, {
        tier: "free",
        rateKind: "read",
        requiredScope: "mcp:read",
      });
      if (blocked) {
        throw new Error(
          blocked.content[0]?.type === "text" ? blocked.content[0].text : "Access denied",
        );
      }
      const gameRaw = Array.isArray(variables.game) ? variables.game[0] : variables.game;
      const deckIdRaw = Array.isArray(variables.deckId) ? variables.deckId[0] : variables.deckId;
      if (!isGameId(gameRaw) || !deckIdRaw) {
        throw new Error("Invalid game or deckId resource URI.");
      }

      const deck = await ctx.convex.query(api.decks.getById, {
        game: gameRaw,
        deckId: deckIdRaw,
      });
      if (!deck) {
        throw new Error(`Deck not found or not accessible: ${deckIdRaw}`);
      }
      const validation = await ctx.convex
        .query(api.deckValidation.validateDeck, { deckId: deck._id as Id<"decks"> })
        .catch(() => null);

      return {
        contents: [
          {
            uri: uri.href,
            mimeType: "application/json",
            text: JSON.stringify({ deck, validation }, null, 2),
          },
        ],
      };
    },
  );

  const appResourceMeta = buildMcpAppResourceMeta();

  server.registerResource(
    "card-gallery-ui",
    CARD_GALLERY_APP_URI,
    {
      title: "TCGDecks.gg Card Gallery UI",
      description:
        "Interactive MCP App view for rendering card art grids, inspect panels, and transform faces from get_cards, get_card, and get_collection.",
      mimeType: MCP_APP_RESOURCE_MIME_TYPE,
      _meta: appResourceMeta,
    },
    async (uri) => ({
      contents: [
        {
          uri: uri.href,
          mimeType: MCP_APP_RESOURCE_MIME_TYPE,
          text: renderCardGalleryAppHtml(),
          _meta: appResourceMeta,
        },
      ],
    }),
  );

  server.registerResource(
    "deck-viewer-ui",
    DECK_VIEWER_APP_URI,
    {
      title: "TCGDecks.gg Deck Viewer UI",
      description:
        "Interactive MCP App view for rendering complete saved or draft decks with card art grouped by type, setup character/legends, quantities, legality badges, and section tabs from get_deck and preview_deck.",
      mimeType: MCP_APP_RESOURCE_MIME_TYPE,
      _meta: appResourceMeta,
    },
    async (uri) => ({
      contents: [
        {
          uri: uri.href,
          mimeType: MCP_APP_RESOURCE_MIME_TYPE,
          text: renderDeckViewerAppHtml(),
          _meta: appResourceMeta,
        },
      ],
    }),
  );
}
