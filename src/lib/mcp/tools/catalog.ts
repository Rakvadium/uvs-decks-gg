import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { api } from "../../../../convex/_generated/api";
import type { Doc, Id } from "../../../../convex/_generated/dataModel";
import { DEFAULT_GAME_ID } from "@shared/games/types";
import { buildCardNameIndex, findCardByName } from "@shared/games/uvs/deck-text";
import { normalizeDeckSetup } from "@shared/games/uvs/setup";
import {
  computeIllegalSetCodesForFormat,
  filterCatalogCards,
  loadCachedCatalog,
  summarizeCard,
  withPublicCardImageUrl,
} from "../catalog-cache";
import { gameSchema, registerGatedTool, type McpRequestContext } from "../types";
import { CARD_GALLERY_APP_URI } from "../ui/apps";

export function registerCatalogTools(server: McpServer, ctx: McpRequestContext): void {
  registerGatedTool(server, ctx, {
    name: "search_cards",
    title: "Search Card Catalog",
    description:
      "Searches released cards across UniVersus or Cyberpunk TCG using text/Scryfall-like syntax (see resource tcgdecks://search-syntax) and/or structured filters (type, rarity, setCode, symbols, keywords, difficulty, control, speed, damage, zones, color, cost, power, ram, tags). Silent research tool (does not open a UI widget)—after researching, call get_cards (for card suggestions) or preview_deck (for a full decklist) once to display cards visually.",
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
      symbols: z
        .array(z.string())
        .optional()
        .describe("Exact UVS resource symbols that must all appear on the card (for deckbuilding legality including attuned + infinity cards, use forDeckId or deckIdentity + characterSymbols instead)."),
      forDeckId: z
        .string()
        .min(1)
        .optional()
        .describe("Deck ID to automatically filter to cards legal for that deck's starting character, selected identity symbol, attuned cards matching ANY of the character's symbols, infinity cards, main-deck eligibility, and format legality (automatically excludes rotated/non-legal sets and banned cards). ALWAYS use this when searching suggestions for a UVS deck."),
      format: z
        .string()
        .min(1)
        .optional()
        .describe("Format key (e.g. 'standard', 'retro') to exclude rotated/illegal sets and banned cards. Automatically defaults to the deck's format when forDeckId is provided."),
      deckIdentity: z
        .string()
        .min(1)
        .optional()
        .describe("UniVersus deck identity symbol (e.g. 'air'). Matches normal cards with this symbol, infinity cards, and attuned cards matching characterSymbols (or deckIdentity if characterSymbols is omitted)."),
      characterSymbols: z
        .array(z.string().min(1))
        .optional()
        .describe("Starting character symbols (e.g. ['air', 'death', 'water']) used with deckIdentity so attuned cards matching ANY of the character's symbols are included."),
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
        .describe("Include full ability text in each search result (defaults to true so you can evaluate real card synergy)."),
      includeBackFaces: z.boolean().optional().describe("Include back faces of transform cards."),
      limit: z.number().int().min(1).max(50).optional().describe("Max cards to return (default 25, max 50)."),
      offset: z.number().int().min(0).optional().describe("Offset for pagination (default 0)."),
    },
    handler: async (args, { convex }) => {
      const game = args.game ?? DEFAULT_GAME_ID;
      const limit = args.limit ?? 25;
      const offset = args.offset ?? 0;
      const includeText = args.includeText ?? true;

      const catalog = await loadCachedCatalog(convex, game);

      let resolvedDeckIdentity = args.deckIdentity?.trim() || undefined;
      let resolvedCharacterSymbols = args.characterSymbols;
      let resolvedFormat = args.format?.trim() || undefined;
      let mainDeckEligibleOnly = false;
      const excludeCardIds = new Set<string>();
      let excludeSetCodes: Set<string> | undefined;
      let deckPool:
        | {
            deckId: string;
            deckName: string;
            format?: string;
            deckIdentity?: string;
            characterSymbols: string[];
          }
        | undefined;

      if (args.forDeckId) {
        const deck = await convex.query(api.decks.getById, {
          game,
          deckId: args.forDeckId,
        });
        if (!deck) {
          throw new Error(`Deck not found or not accessible: ${args.forDeckId}`);
        }
        if (!resolvedFormat && deck.format?.trim()) {
          resolvedFormat = deck.format.trim();
        }
        if (game === "uvs") {
          const setup = normalizeDeckSetup(deck);
          if (!resolvedDeckIdentity && setup.selectedIdentity?.trim()) {
            resolvedDeckIdentity = setup.selectedIdentity.trim();
          }
          if (!resolvedCharacterSymbols && setup.startingCharacterId) {
            const starterFromCatalog = catalog?.find(
              (c) => String(c._id) === String(setup.startingCharacterId),
            );
            const starter =
              starterFromCatalog ??
              (await convex.query(api.cards.getById, {
                game,
                cardId: setup.startingCharacterId as Id<"cards">,
              }));
            if (starter?.symbols) {
              resolvedCharacterSymbols = starter.symbols
                .split(/[,|]/)
                .map((s) => s.trim())
                .filter(Boolean);
            }
          }
          mainDeckEligibleOnly = true;
        }

        deckPool = {
          deckId: String(deck._id),
          deckName: deck.name,
          format: resolvedFormat,
          deckIdentity: resolvedDeckIdentity,
          characterSymbols: resolvedCharacterSymbols ?? [],
        };
      }

      if (resolvedFormat) {
        const [sets, setLegalities, cardLegalities] = await Promise.all([
          convex.query(api.sets.list, { game }).catch(() => []),
          convex
            .query(api.formats.getSetLegalityByFormat, {
              game,
              formatKey: resolvedFormat,
            })
            .catch(() => []),
          convex
            .query(api.formats.getCardLegalityByFormat, {
              game,
              formatKey: resolvedFormat,
            })
            .catch(() => []),
        ]);
        const now = Date.now();
        excludeSetCodes = computeIllegalSetCodesForFormat(
          sets,
          setLegalities,
          resolvedFormat,
          now,
        );
        for (const entry of cardLegalities) {
          if (
            entry.status === "banned" &&
            (entry.effectiveDate === undefined || entry.effectiveDate <= now)
          ) {
            excludeCardIds.add(String(entry.cardId));
          }
        }
      }

      const effectiveFilters = {
        ...args,
        deckIdentity: resolvedDeckIdentity,
        characterSymbols: resolvedCharacterSymbols,
        mainDeckEligibleOnly,
        excludeCardIds: excludeCardIds.size > 0 ? excludeCardIds : undefined,
        excludeSetCodes: excludeSetCodes && excludeSetCodes.size > 0 ? excludeSetCodes : undefined,
      };

      if (catalog) {
        const matched = filterCatalogCards(catalog, effectiveFilters);
        const page = matched
          .slice(offset, offset + limit)
          .map((card) => summarizeCard(card, includeText));
        return {
          game,
          source: "catalog",
          ...(resolvedFormat ? { format: resolvedFormat } : {}),
          ...(deckPool ? { deckPool } : {}),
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

      const filtered = filterCatalogCards(rows, effectiveFilters);
      const sliced = filtered
        .slice(offset, offset + limit)
        .map((card) => summarizeCard(card, includeText));

      return {
        game,
        source: "convex",
        ...(resolvedFormat ? { format: resolvedFormat } : {}),
        ...(deckPool ? { deckPool } : {}),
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
    uiResourceUri: CARD_GALLERY_APP_URI,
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
        card: withPublicCardImageUrl(card),
        backCard: backCard ? withPublicCardImageUrl(backCard) : null,
        frontCard: frontCard ? withPublicCardImageUrl(frontCard) : null,
        variants: variants.map((v) => summarizeCard(v, false)),
        legalities,
        textHistory,
      };
    },
  });

  registerGatedTool(server, ctx, {
    name: "get_cards",
    title: "Batch Fetch & Display Multiple Cards",
    description:
      "Batch-fetches up to 80 cards in a single call by cardIds and/or card names and renders them in a single interactive Card Gallery UI with card art, ability text, and back faces. Use this once to show suggested cards (for a full decklist with quantities and sections, use preview_deck instead).",
    tier: "free",
    uiResourceUri: CARD_GALLERY_APP_URI,
    inputSchema: {
      game: gameSchema,
      cardIds: z
        .array(z.string().min(1))
        .max(80)
        .optional()
        .describe("Up to 80 Convex card IDs to fetch in one call."),
      names: z
        .array(z.string().min(1))
        .max(80)
        .optional()
        .describe("Up to 80 card names to resolve in one call (exact or punctuation-normalized)."),
      includeText: z
        .boolean()
        .optional()
        .describe("Include full ability text for each card (defaults to true)."),
    },
    handler: async (args, { convex }) => {
      const game = args.game ?? DEFAULT_GAME_ID;
      const includeText = args.includeText ?? true;
      const cardIds = Array.from(new Set(args.cardIds ?? []));
      const names = Array.from(new Set((args.names ?? []).map((n) => n.trim()).filter(Boolean)));

      if (cardIds.length === 0 && names.length === 0) {
        throw new Error("Provide at least one cardId in cardIds or one card name in names.");
      }

      const foundById = new Map<string, Doc<"cards">>();
      const notFoundIds: string[] = [];
      const notFoundNames: string[] = [];

      const catalog = await loadCachedCatalog(convex, game);
      const catalogById = catalog
        ? new Map<string, Doc<"cards">>(catalog.map((c) => [String(c._id), c]))
        : null;

      if (cardIds.length > 0) {
        if (catalogById) {
          for (const id of cardIds) {
            const match = catalogById.get(id);
            if (match) foundById.set(String(match._id), match);
            else notFoundIds.push(id);
          }
        } else {
          const rows = await convex.query(api.cards.batchGetCardsByIds, {
            game,
            ids: cardIds as Id<"cards">[],
          });
          const rowMap = new Map<string, Doc<"cards">>(rows.map((r) => [String(r._id), r]));
          for (const id of cardIds) {
            const match = rowMap.get(id);
            if (match) foundById.set(String(match._id), match);
            else notFoundIds.push(id);
          }
        }
      }

      if (names.length > 0) {
        if (catalog) {
          const idx = buildCardNameIndex(catalog);
          for (const name of names) {
            const match = findCardByName(name, idx);
            if (match) foundById.set(String(match._id), match);
            else notFoundNames.push(name);
          }
        } else {
          for (const name of names) {
            const candidates = await convex.query(api.cards.searchCards, {
              game,
              query: name,
              searchTier: "name",
              limit: 10,
            });
            const localIdx = buildCardNameIndex(candidates);
            const match = findCardByName(name, localIdx);
            if (match) foundById.set(String(match._id), match);
            else notFoundNames.push(name);
          }
        }
      }

      const foundCards = Array.from(foundById.values());
      const backIds = Array.from(
        new Set<Id<"cards">>(
          foundCards
            .map((c) => c.backCardId)
            .filter((id): id is Id<"cards"> => Boolean(id)),
        ),
      );
      const backCardMap = new Map<string, Doc<"cards">>();
      if (backIds.length > 0) {
        if (catalogById) {
          for (const id of backIds) {
            const back = catalogById.get(String(id));
            if (back) backCardMap.set(String(id), back);
          }
        } else {
          const backRows = await convex.query(api.cards.batchGetCardsByIds, {
            game,
            ids: backIds,
          });
          for (const back of backRows) {
            backCardMap.set(String(back._id), back);
          }
        }
      }

      const cards = foundCards.map((card) => {
        const summary = summarizeCard(card, includeText);
        const back = card.backCardId ? backCardMap.get(String(card.backCardId)) : undefined;
        const backSummary = back ? summarizeCard(back, includeText) : undefined;
        return {
          ...summary,
          ...(backSummary?.imageUrl ? { backCardImageUrl: backSummary.imageUrl } : {}),
        };
      });

      return {
        game,
        count: cards.length,
        cards,
        ...(notFoundIds.length > 0 ? { notFoundIds } : {}),
        ...(notFoundNames.length > 0 ? { notFoundNames } : {}),
      };
    },
  });

  registerGatedTool(server, ctx, {
    name: "list_characters",
    title: "List Characters / Leaders",
    description:
      "Lists or searches playable Characters (UniVersus) or Legends (Cyberpunk TCG) for deckbuilding. Silent research tool (call get_cards or get_card to visually display specific characters).",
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
