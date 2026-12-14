import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { api } from "../../../../convex/_generated/api";
import type { Doc, Id } from "../../../../convex/_generated/dataModel";
import { DEFAULT_GAME_ID } from "@shared/games/types";
import {
  filterCatalogCards,
  loadCachedCatalog,
  summarizeCard,
} from "../catalog-cache";
import { gameSchema, registerGatedTool, type McpRequestContext } from "../types";

export function registerCatalogTools(server: McpServer, ctx: McpRequestContext): void {
  registerGatedTool(server, ctx, {
    name: "search_cards",
    title: "Search Card Catalog",
    description:
      "Searches released cards across UniVersus or Cyberpunk TCG using text/Scryfall-like syntax (see resource tcgdecks://search-syntax) and/or structured filters (type, rarity, setCode, symbols, keywords, difficulty, control, speed, damage, zones, color, cost, power, ram, tags). Returns compact card summaries.",
    tier: "free",
    inputSchema: {
      game: gameSchema,
      query: z
        .string()
        .optional()
        .describe('Free-text or search syntax query (e.g. "fire d>=4 c:5" or "Deku").'),
      searchTier: z
        .enum(["name", "keywords", "all"])
        .optional()
        .describe("Fallback Convex full-text search tier when catalog cache is unavailable."),
      type: z.array(z.string()).optional().describe("Card types (e.g. ['Foundation', 'Attack'])."),
      rarity: z.array(z.string()).optional().describe("Rarities (e.g. ['Rare', 'Ultra Rare'])."),
      setCode: z.array(z.string()).optional().describe("Set codes (e.g. ['TMNT01', 'AOT02'])."),
      symbols: z.array(z.string()).optional().describe("UVS resource symbols (all must match)."),
      keywords: z.array(z.string()).optional().describe("Card keywords (all must match)."),
      difficultyMin: z.number().optional(),
      difficultyMax: z.number().optional(),
      controlMin: z.number().optional(),
      controlMax: z.number().optional(),
      speedMin: z.number().optional(),
      speedMax: z.number().optional(),
      damageMin: z.number().optional(),
      damageMax: z.number().optional(),
      attackZone: z.string().optional().describe("UVS attack zone (high, mid, low)."),
      blockZone: z.string().optional().describe("UVS block zone (high, mid, low)."),
      color: z.array(z.string()).optional().describe("Cyberpunk card colors."),
      costMin: z.number().optional(),
      costMax: z.number().optional(),
      powerMin: z.number().optional(),
      powerMax: z.number().optional(),
      ramMin: z.number().optional(),
      ramMax: z.number().optional(),
      tags: z.array(z.string()).optional().describe("Cyberpunk tags (all must match)."),
      includeText: z
        .boolean()
        .optional()
        .describe("Include full ability text in each search result (defaults to false)."),
      includeBackFaces: z.boolean().optional().describe("Include back faces of transform cards."),
      limit: z.number().int().min(1).max(50).optional().describe("Max cards to return (default 25, max 50)."),
      offset: z.number().int().min(0).optional().describe("Offset for pagination (default 0)."),
    },
    handler: async (args, { convex }) => {
      const game = args.game ?? DEFAULT_GAME_ID;
      const limit = args.limit ?? 25;
      const offset = args.offset ?? 0;

      const catalog = await loadCachedCatalog(convex, game);
      if (catalog) {
        const matched = filterCatalogCards(catalog, args);
        const page = matched
          .slice(offset, offset + limit)
          .map((card) => summarizeCard(card, Boolean(args.includeText)));
        return {
          game,
          source: "catalog",
          totalMatches: matched.length,
          offset,
          limit,
          hasMore: offset + page.length < matched.length,
          cards: page,
        };
      }

      // Fallback to Convex queries when no static R2 catalog is configured (e.g., local dev).
      let rows: Doc<"cards">[] = [];
      if (args.query?.trim() && !args.query.includes(":")) {
        rows = await convex.query(api.cards.searchCards, {
          game,
          query: args.query.trim(),
          searchTier: args.searchTier ?? "all",
          type: args.type?.length === 1 ? args.type[0] : undefined,
          rarity: args.rarity?.length === 1 ? args.rarity[0] : undefined,
          limit: 200,
        });
      } else {
        const page = await convex.query(api.cards.listPaginated, {
          game,
          paginationOpts: { numItems: 50, cursor: null },
          search: args.query?.trim() && !args.query.includes(":") ? args.query.trim() : undefined,
          type: args.type,
          rarity: args.rarity,
          setCode: args.setCode,
        });
        rows = page.page;
      }

      const filtered = filterCatalogCards(rows, args);
      const sliced = filtered
        .slice(offset, offset + limit)
        .map((card) => summarizeCard(card, Boolean(args.includeText)));

      return {
        game,
        source: "convex",
        totalMatches: filtered.length,
        offset,
        limit,
        hasMore: offset + sliced.length < filtered.length,
        cards: sliced,
      };
    },
  });

  registerGatedTool(server, ctx, {
    name: "get_card",
    title: "Get Full Card Details",
    description:
      "Fetches complete details for a single card including ability text, transform back/front face, alt-art variants, format legalities, and errata/text history.",
    tier: "free",
    inputSchema: {
      game: gameSchema,
      cardId: z.string().min(1).describe("Convex card ID."),
    },
    handler: async (args, { convex }) => {
      const cardId = args.cardId as Id<"cards">;
      const card = await convex.query(api.cards.getById, {
        game: args.game,
        cardId,
      });
      if (!card) {
        throw new Error(`Card not found: ${args.cardId}`);
      }

      const [backCard, frontCard, variants, formats, textHistory] = await Promise.all([
        card.backCardId
          ? convex.query(api.cards.getBackCard, { game: args.game, cardId })
          : Promise.resolve(null),
        card.frontCardId
          ? convex.query(api.cards.getFrontCard, { game: args.game, cardId })
          : Promise.resolve(null),
        card.oracleId
          ? convex
              .query(api.cards.getCardVariants, { game: args.game, oracleId: card.oracleId })
              .catch(() => [])
          : Promise.resolve([]),
        convex.query(api.formats.list, { game: args.game }).catch(() => []),
        convex.query(api.cards.listTextHistory, { game: args.game, cardId }).catch(() => []),
      ]);

      const legalities = await Promise.all(
        formats.map(async (fmt) => {
          const entry = await convex
            .query(api.formats.getCardLegality, {
              game: args.game,
              cardId,
              formatKey: fmt.key,
            })
            .catch(() => null);
          return { formatKey: fmt.key, formatName: fmt.name, legality: entry };
        }),
      );

      return {
        card,
        backCard,
        frontCard,
        variants: variants.map((v) => summarizeCard(v, false)),
        legalities,
        textHistory,
      };
    },
  });

  registerGatedTool(server, ctx, {
    name: "list_characters",
    title: "List Characters / Leaders",
    description:
      "Lists or searches playable Characters (UniVersus) or Legends (Cyberpunk TCG) for deckbuilding.",
    tier: "free",
    inputSchema: {
      game: gameSchema,
      search: z.string().optional().describe("Optional name search filter."),
      limit: z.number().int().min(1).max(50).optional().describe("Page size (default 25, max 50)."),
      cursor: z.string().nullable().optional().describe("Pagination cursor from previous response."),
    },
    handler: async (args, { convex }) => {
      const result = await convex.query(api.cards.listCharactersPaginated, {
        game: args.game,
        search: args.search,
        paginationOpts: {
          numItems: args.limit ?? 25,
          cursor: args.cursor ?? null,
        },
      });
      return {
        characters: result.page.map((card) => summarizeCard(card, true)),
        isDone: result.isDone,
        continueCursor: result.continueCursor,
      };
    },
  });

  registerGatedTool(server, ctx, {
    name: "list_sets",
    title: "List Card Sets",
    description:
      "Lists all sets for a game (or fetches a single set by setCode) with release dates, rotation/future flags, spotlight IP, and card counts.",
    tier: "free",
    inputSchema: {
      game: gameSchema,
      setCode: z.string().optional().describe("Optional set code to fetch a single set."),
    },
    handler: async (args, { convex }) => {
      if (args.setCode) {
        const set = await convex.query(api.sets.getByCode, {
          game: args.game,
          code: args.setCode.trim(),
        });
        return { set };
      }
      const sets = await convex.query(api.sets.list, { game: args.game });
      return { count: sets.length, sets };
    },
  });

  registerGatedTool(server, ctx, {
    name: "list_formats",
    title: "List Playable Formats & Legality Rules",
    description:
      "Lists all playable formats for a game, or inspects a specific format's rules, legal sets, and banned/restricted card overrides.",
    tier: "free",
    inputSchema: {
      game: gameSchema,
      formatKey: z
        .string()
        .optional()
        .describe("Optional format key (e.g. 'standard', 'retro') to inspect legality details."),
      includeLegalityDetails: z
        .boolean()
        .optional()
        .describe("When formatKey is provided, also return set and card legality overrides."),
    },
    handler: async (args, { convex }) => {
      if (args.formatKey) {
        const format = await convex.query(api.formats.getByKey, {
          game: args.game,
          key: args.formatKey,
        });
        if (!format) {
          throw new Error(`Format not found: ${args.formatKey}`);
        }
        if (!args.includeLegalityDetails) {
          return { format };
        }
        const [setLegalities, cardLegalities] = await Promise.all([
          convex.query(api.formats.getSetLegalityByFormat, {
            game: args.game,
            formatKey: format.key,
          }),
          convex.query(api.formats.getCardLegalityByFormat, {
            game: args.game,
            formatKey: format.key,
          }),
        ]);
        return { format, setLegalities, cardLegalities };
      }
      const formats = await convex.query(api.formats.list, { game: args.game });
      return { count: formats.length, formats };
    },
  });
}
