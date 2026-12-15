import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { api } from "../../../../convex/_generated/api";
import type { Doc, Id } from "../../../../convex/_generated/dataModel";
import { DEFAULT_GAME_ID, type GameId } from "@shared/games/types";
import { getSharedGameModule } from "@shared/games/registry";
import { buildCardNameIndex, findCardByName } from "@shared/games/uvs/deck-text";
import {
  buildCardsWithCounts,
  calculateTotalCount,
  calculateUniqueCount,
  getCostCurve,
  getRarityDistribution,
  getTypeDistribution,
} from "@/lib/deck-calculations";
import { loadCachedCatalog, summarizeCard } from "../catalog-cache";
import { gameSchema, registerGatedTool, type McpRequestContext } from "../types";
import { DECK_VIEWER_APP_URI } from "../ui/apps";

const visibilitySchema = z.enum([
  "private",
  "share",
  "unlisted",
  "public",
  "tournament",
  "team",
]);

const sectionSchema = z.enum(["main", "side", "reference"]);

const previewDeckEntrySchema = z.object({
  cardId: z.string().min(1).optional().describe("Convex card ID (preferred when known)."),
  name: z.string().min(1).optional().describe("Card name (exact or punctuation-normalized)."),
  count: z.number().int().min(1).max(50).optional().describe("Number of copies (defaults to 1)."),
});

const deckSetupSchema = z.discriminatedUnion("game", [
  z.object({
    game: z.literal("uvs"),
    startingCharacterId: z.string().optional(),
    selectedIdentity: z.string().optional(),
  }),
  z.object({
    game: z.literal("cyberpunk"),
    legendIds: z.array(z.string()).optional(),
  }),
]);

async function loadHydratedDeck(
  ctx: McpRequestContext,
  game: GameId,
  deckIdStr: string,
  includeCardText: boolean,
) {
  const deck = await ctx.convex.query(api.decks.getById, { game, deckId: deckIdStr });
  if (!deck) {
    throw new Error(`Deck not found or not accessible: ${deckIdStr}`);
  }

  const deckModule = getSharedGameModule(game).deck;
  const setup = deckModule.normalizeSetup<Id<"cards">>(deck);
  const setupIds = deckModule.setupCardIds(setup);

  const allIds = Array.from(
    new Set<Id<"cards">>([
      ...setupIds,
      ...deck.mainCardIds,
      ...deck.sideCardIds,
      ...deck.referenceCardIds,
    ]),
  );

  const [cards, validation, socialStats] = await Promise.all([
    allIds.length > 0
      ? ctx.convex.query(api.cards.batchGetCardsByIds, { game, ids: allIds })
      : Promise.resolve([] as Doc<"cards">[]),
    ctx.convex.query(api.deckValidation.validateDeck, { deckId: deck._id }).catch(() => null),
    ctx.convex.query(api.social.getDeckStats, { deckId: deck._id }).catch(() => null),
  ]);

  const cardMap = new Map<string, Doc<"cards">>();
  for (const card of cards) {
    cardMap.set(String(card._id), card);
  }

  const hydrateSection = (ids: Id<"cards">[], quantities: Record<string, number>) =>
    ids
      .map((id) => {
        const card = cardMap.get(String(id));
        const count = quantities[String(id)] ?? 0;
        if (!card || count <= 0) return null;
        return { count, card: summarizeCard(card, includeCardText) };
      })
      .filter((entry): entry is NonNullable<typeof entry> => entry !== null);

  const mainCardDocs = deck.mainCardIds
    .map((id) => cardMap.get(String(id)))
    .filter((c): c is Doc<"cards"> => Boolean(c));
  const mainWithCounts = buildCardsWithCounts(mainCardDocs, deck.mainQuantities);

  const symbolDistribution: Record<string, number> = {};
  for (const { card, count } of mainWithCounts) {
    for (const sym of (card.symbols ?? "").split("|").map((s) => s.trim()).filter(Boolean)) {
      symbolDistribution[sym] = (symbolDistribution[sym] ?? 0) + count;
    }
  }

  const mainCount = calculateTotalCount(deck.mainQuantities);
  const sideCount = calculateTotalCount(deck.sideQuantities);
  const referenceCount = calculateTotalCount(deck.referenceQuantities);

  return {
    deck: {
      _id: deck._id,
      game,
      name: deck.name,
      description: deck.description,
      format: deck.format,
      subFormat: deck.subFormat,
      visibility: deck.visibility ?? (deck.isPublic ? "public" : "private"),
      teamId: deck.teamId,
      teamCollaboration: deck.teamCollaboration,
      revision: deck.revision ?? 0,
      ownerUserId: deck.userId,
      ownerUsername: (deck as Doc<"decks"> & { ownerUsername?: string }).ownerUsername,
      setup,
      setupCards: setupIds
        .map((id) => cardMap.get(String(id)))
        .filter((c): c is Doc<"cards"> => Boolean(c))
        .map((c) => summarizeCard(c, includeCardText)),
    },
    sections: {
      main: hydrateSection(deck.mainCardIds, deck.mainQuantities),
      side: hydrateSection(deck.sideCardIds, deck.sideQuantities),
      reference: hydrateSection(deck.referenceCardIds, deck.referenceQuantities),
    },
    stats: {
      mainCount,
      sideCount,
      referenceCount,
      totalCards: mainCount + sideCount + referenceCount,
      uniqueMainCards: calculateUniqueCount(deck.mainQuantities),
      typeDistribution: getTypeDistribution(mainWithCounts),
      rarityDistribution: getRarityDistribution(mainWithCounts),
      symbolDistribution,
      difficultyCurve: getCostCurve(mainWithCounts, "difficulty"),
      controlCurve: getCostCurve(mainWithCounts, "control"),
    },
    validation,
    socialStats,
  };
}

export function registerDeckTools(server: McpServer, ctx: McpRequestContext): void {
  registerGatedTool(server, ctx, {
    name: "list_decks",
    title: "List Decks",
    description:
      'Lists decks accessible to the signed-in user by scope: "mine" (your own decks), "teams" (your team decks), "public", "tournament", or "user" (public decks for another userId). Free tier includes reading your own decks.',
    tier: "free",
    inputSchema: {
      game: gameSchema,
      scope: z
        .enum(["mine", "teams", "public", "tournament", "user"])
        .optional()
        .describe('Which decks to list (defaults to "mine").'),
      userId: z
        .string()
        .optional()
        .describe('Required when scope is "user". Ignored for other scopes.'),
      search: z.string().optional().describe("Filter decks by name or description."),
      visibility: visibilitySchema.optional().describe('Filter by visibility (when scope is "mine").'),
      limit: z.number().int().min(1).max(100).optional().describe("Max decks returned (default 50)."),
    },
    handler: async (args, { convex, userId }) => {
      const game = args.game ?? DEFAULT_GAME_ID;
      const scope = args.scope ?? "mine";
      const limit = args.limit ?? 50;

      if (scope === "teams") {
        const entries = await convex.query(api.teams.teamDecks.listAggregatedForMyTeams, {
          collaboration: "all",
        });
        const filtered = entries
          .filter((entry) => {
            if (!args.search?.trim()) return true;
            const q = args.search.trim().toLowerCase();
            return (
              entry.name.toLowerCase().includes(q) ||
              entry.teamName.toLowerCase().includes(q)
            );
          })
          .slice(0, limit);
        return {
          game,
          scope,
          count: filtered.length,
          decks: filtered.map((entry) => ({
            _id: entry._id,
            name: entry.name,
            ownerUserId: entry.userId,
            ownerUsername: entry.ownerUsername,
            teamId: entry.teamId,
            teamName: entry.teamName,
            teamCollaboration: entry.teamCollaboration,
          })),
        };
      }

      let decks: Doc<"decks">[] = [];
      if (scope === "mine") {
        decks = await convex.query(api.decks.listByUser, {
          game,
          userId,
          search: args.search,
          visibility: args.visibility,
        });
      } else if (scope === "user") {
        if (!args.userId) {
          throw new Error('userId is required when scope is "user".');
        }
        decks = await convex.query(api.decks.listByUser, {
          game,
          userId: args.userId as Id<"users">,
          search: args.search,
        });
      } else if (scope === "public") {
        decks = await convex.query(api.decks.listPublic, { game, search: args.search });
      } else {
        decks = await convex.query(api.decks.listTournament, { game, search: args.search });
      }

      return {
        game,
        scope,
        totalCount: decks.length,
        decks: decks.slice(0, limit).map((deck) => ({
          _id: deck._id,
          name: deck.name,
          description: deck.description,
          format: deck.format,
          visibility: deck.visibility ?? (deck.isPublic ? "public" : "private"),
          ownerUsername: (deck as Doc<"decks"> & { ownerUsername?: string }).ownerUsername,
          mainCount: calculateTotalCount(deck.mainQuantities),
          sideCount: calculateTotalCount(deck.sideQuantities),
          referenceCount: calculateTotalCount(deck.referenceQuantities),
          revision: deck.revision ?? 0,
        })),
      };
    },
  });

  registerGatedTool(server, ctx, {
    name: "get_deck",
    title: "Get Hydrated Deck Details & Stats",
    description:
      "Fetches a deck with all hydrated cards grouped by main/side/reference sections, setup character/legends, format legality validation, composition & curve stats, and social likes/views. Available on Free tier.",
    tier: "free",
    uiResourceUri: DECK_VIEWER_APP_URI,
    inputSchema: {
      game: gameSchema,
      deckId: z.string().min(1).describe("Deck ID."),
      includeCardText: z
        .boolean()
        .optional()
        .describe("Include full ability text for each card (defaults to true so you can read character and card synergies)."),
    },
    handler: async (args, reqCtx) => {
      const game = args.game ?? DEFAULT_GAME_ID;
      return await loadHydratedDeck(reqCtx, game, args.deckId, args.includeCardText ?? true);
    },
  });

  registerGatedTool(server, ctx, {
    name: "preview_deck",
    title: "Preview Proposed Deck Visually",
    description:
      "Renders a complete proposed or draft deck (before saving to TCGDecks.gg) in ONE interactive Deck Viewer UI with card art, starting Character/Legends, card quantities (4x, 3x, etc.), Main/Sideboard/Reference sections, type breakdown, and difficulty/control curves. Accepts cardIds and/or card names for up to 100 unique cards in a single call—use this instead of calling get_cards multiple times when showing a decklist. Available on Free tier.",
    tier: "free",
    uiResourceUri: DECK_VIEWER_APP_URI,
    inputSchema: {
      game: gameSchema,
      name: z.string().min(1).max(120).optional().describe("Deck title (defaults to 'Draft Deck')."),
      description: z.string().max(500).optional().describe("Optional short deck description or gameplan."),
      format: z.string().max(60).optional().describe("Optional format label (e.g. 'standard', 'retro')."),
      setupCardIds: z
        .array(z.string().min(1))
        .max(5)
        .optional()
        .describe("Starting Character (UVS) or Legend (Cyberpunk) card IDs."),
      setupNames: z
        .array(z.string().min(1))
        .max(5)
        .optional()
        .describe("Starting Character (UVS) or Legend (Cyberpunk) card names."),
      main: z
        .array(previewDeckEntrySchema)
        .max(100)
        .describe("Main deck entries ({ cardId or name, count })."),
      side: z
        .array(previewDeckEntrySchema)
        .max(50)
        .optional()
        .describe("Optional sideboard entries ({ cardId or name, count })."),
      reference: z
        .array(previewDeckEntrySchema)
        .max(30)
        .optional()
        .describe("Optional reference entries ({ cardId or name, count })."),
      includeCardText: z
        .boolean()
        .optional()
        .describe("Include full ability text for click-to-inspect (defaults to true)."),
    },
    handler: async (args, { convex }) => {
      const game = args.game ?? DEFAULT_GAME_ID;
      const includeText = args.includeCardText ?? true;

      const allEntries = [
        ...(args.main ?? []),
        ...(args.side ?? []),
        ...(args.reference ?? []),
      ];
      const requestedIds = new Set<string>(args.setupCardIds ?? []);
      const requestedNames = new Set<string>(
        (args.setupNames ?? []).map((n) => n.trim()).filter(Boolean),
      );
      for (const entry of allEntries) {
        if (entry.cardId?.trim()) requestedIds.add(entry.cardId.trim());
        if (entry.name?.trim()) requestedNames.add(entry.name.trim());
      }

      const cardById = new Map<string, Doc<"cards">>();
      const cardByName = new Map<string, Doc<"cards">>();
      const unresolved: string[] = [];

      const catalog = await loadCachedCatalog(convex, game);
      if (catalog) {
        const catalogById = new Map<string, Doc<"cards">>(
          catalog.map((c) => [String(c._id), c]),
        );
        for (const id of requestedIds) {
          const match = catalogById.get(id);
          if (match) cardById.set(id, match);
          else unresolved.push(id);
        }
        if (requestedNames.size > 0) {
          const nameIndex = buildCardNameIndex(catalog);
          for (const name of requestedNames) {
            const match = findCardByName(name, nameIndex);
            if (match) {
              cardByName.set(name, match);
              cardById.set(String(match._id), match);
            } else {
              unresolved.push(name);
            }
          }
        }
      } else {
        if (requestedIds.size > 0) {
          const rows = await convex.query(api.cards.batchGetCardsByIds, {
            game,
            ids: Array.from(requestedIds) as Id<"cards">[],
          });
          for (const row of rows) {
            cardById.set(String(row._id), row);
          }
          for (const id of requestedIds) {
            if (!cardById.has(id)) unresolved.push(id);
          }
        }
        for (const name of requestedNames) {
          const candidates = await convex.query(api.cards.searchCards, {
            game,
            query: name,
            searchTier: "name",
            limit: 10,
          });
          const match = findCardByName(name, buildCardNameIndex(candidates));
          if (match) {
            cardByName.set(name, match);
            cardById.set(String(match._id), match);
          } else {
            unresolved.push(name);
          }
        }
      }

      const resolveEntryCard = (entry: { cardId?: string; name?: string }) => {
        if (entry.cardId?.trim()) {
          const found = cardById.get(entry.cardId.trim());
          if (found) return found;
        }
        if (entry.name?.trim()) {
          return cardByName.get(entry.name.trim()) ?? null;
        }
        return null;
      };

      const hydrateDraftSection = (
        entries: Array<{ cardId?: string; name?: string; count?: number }> | undefined,
      ) => {
        const merged = new Map<string, { card: Doc<"cards">; count: number }>();
        for (const entry of entries ?? []) {
          const card = resolveEntryCard(entry);
          if (!card) continue;
          const id = String(card._id);
          const count = entry.count ?? 1;
          const existing = merged.get(id);
          if (existing) existing.count += count;
          else merged.set(id, { card, count });
        }
        return Array.from(merged.values());
      };

      const setupDocs: Doc<"cards">[] = [];
      const seenSetupIds = new Set<string>();
      for (const id of args.setupCardIds ?? []) {
        const c = cardById.get(id);
        if (c && !seenSetupIds.has(String(c._id))) {
          seenSetupIds.add(String(c._id));
          setupDocs.push(c);
        }
      }
      for (const name of (args.setupNames ?? []).map((n) => n.trim()).filter(Boolean)) {
        const c = cardByName.get(name);
        if (c && !seenSetupIds.has(String(c._id))) {
          seenSetupIds.add(String(c._id));
          setupDocs.push(c);
        }
      }

      const mainResolved = hydrateDraftSection(args.main);
      const sideResolved = hydrateDraftSection(args.side);
      const refResolved = hydrateDraftSection(args.reference);

      const mainQuantities: Record<string, number> = {};
      for (const { card, count } of mainResolved) {
        mainQuantities[String(card._id)] = count;
      }
      const mainWithCounts = buildCardsWithCounts(
        mainResolved.map((e) => e.card),
        mainQuantities,
      );

      const symbolDistribution: Record<string, number> = {};
      for (const { card, count } of mainWithCounts) {
        for (const sym of (card.symbols ?? "")
          .split("|")
          .map((s) => s.trim())
          .filter(Boolean)) {
          symbolDistribution[sym] = (symbolDistribution[sym] ?? 0) + count;
        }
      }

      const mainCount = mainResolved.reduce((sum, e) => sum + e.count, 0);
      const sideCount = sideResolved.reduce((sum, e) => sum + e.count, 0);
      const referenceCount = refResolved.reduce((sum, e) => sum + e.count, 0);

      return {
        deck: {
          isDraft: true,
          game,
          name: args.name?.trim() || "Draft Deck",
          description: args.description?.trim() || undefined,
          format: args.format?.trim() || undefined,
          setupCards: setupDocs.map((c) => summarizeCard(c, includeText)),
        },
        sections: {
          main: mainResolved.map(({ card, count }) => ({
            count,
            card: summarizeCard(card, includeText),
          })),
          side: sideResolved.map(({ card, count }) => ({
            count,
            card: summarizeCard(card, includeText),
          })),
          reference: refResolved.map(({ card, count }) => ({
            count,
            card: summarizeCard(card, includeText),
          })),
        },
        stats: {
          mainCount,
          sideCount,
          referenceCount,
          totalCards: mainCount + sideCount + referenceCount,
          uniqueMainCards: mainResolved.length,
          typeDistribution: getTypeDistribution(mainWithCounts),
          rarityDistribution: getRarityDistribution(mainWithCounts),
          symbolDistribution,
          difficultyCurve: getCostCurve(mainWithCounts, "difficulty"),
          controlCurve: getCostCurve(mainWithCounts, "control"),
        },
        ...(unresolved.length > 0 ? { unresolved } : {}),
      };
    },
  });

  registerGatedTool(server, ctx, {
    name: "export_deck",
    title: "Export Deck as Plain Text",
    description:
      "Exports an accessible deck in the game's standard plain-text decklist format (e.g., UVS Ultra or Cyberpunk deck text). Available on Free tier.",
    tier: "free",
    inputSchema: {
      game: gameSchema,
      deckId: z.string().min(1).describe("Deck ID to export."),
    },
    handler: async (args, reqCtx) => {
      const game = args.game ?? DEFAULT_GAME_ID;
      const mod = getSharedGameModule(game);
      if (mod.features.deckImportExport === false) {
        throw new Error(`Deck text export is not enabled for game "${game}".`);
      }

      const hydrated = await loadHydratedDeck(reqCtx, game, args.deckId, false);
      const character =
        game === "uvs" && hydrated.deck.setupCards[0]
          ? { name: hydrated.deck.setupCards[0].name }
          : null;
      const setupCards =
        game === "cyberpunk"
          ? hydrated.deck.setupCards.map((c) => ({ name: c.name }))
          : undefined;

      const text = mod.deck.text.format({
        character,
        setupCards,
        main: hydrated.sections.main.map((entry) => ({
          name: entry.card.name,
          quantity: entry.count,
          type: entry.card.type,
        })),
        side: hydrated.sections.side.map((entry) => ({
          name: entry.card.name,
          quantity: entry.count,
          type: entry.card.type,
        })),
      });

      return {
        deckId: hydrated.deck._id,
        deckName: hydrated.deck.name,
        formatLabel: mod.features.deckImportExport.formatLabel,
        text,
      };
    },
  });

  registerGatedTool(server, ctx, {
    name: "create_deck",
    title: "Create New Deck",
    description:
      "Creates a new deck (with optional initial cards in main/side/reference sections). Requires Pro subscription.",
    tier: "pro",
    inputSchema: {
      game: gameSchema,
      name: z.string().min(1).max(120).describe("Deck name."),
      description: z.string().max(4000).optional(),
      format: z.string().optional().describe("Format key (defaults to the game's default format)."),
      visibility: visibilitySchema.optional().describe('Visibility (defaults to "private").'),
      teamId: z.string().optional().describe('Required when visibility is "team".'),
      teamCollaboration: z
        .enum(["none", "team_viewable", "team_editable"])
        .optional()
        .describe('Team collaboration level when visibility is "team".'),
      setup: deckSetupSchema.optional().describe("Game-specific setup (UVS character/symbol or Cyberpunk legends)."),
      initialCards: z
        .array(
          z.object({
            cardId: z.string().min(1),
            section: sectionSchema.optional(),
            quantity: z.number().int().min(1).max(99),
          }),
        )
        .max(120)
        .optional()
        .describe("Optional initial cards to add right after creating the deck."),
    },
    handler: async (args, { convex }) => {
      const game = args.game ?? DEFAULT_GAME_ID;
      const setup = args.setup
        ? args.setup.game === "uvs"
          ? {
              game: "uvs" as const,
              startingCharacterId: args.setup.startingCharacterId as Id<"cards"> | undefined,
              selectedIdentity: args.setup.selectedIdentity,
            }
          : {
              game: "cyberpunk" as const,
              legendIds: (args.setup.legendIds ?? []) as Id<"cards">[],
            }
        : undefined;

      const deckId = await convex.mutation(api.decks.create, {
        game,
        name: args.name,
        description: args.description,
        format: args.format,
        visibility: args.visibility,
        teamId: args.teamId as Id<"teams"> | undefined,
        teamCollaboration: args.teamCollaboration,
        setup,
      });

      let addedEntries = 0;
      if (args.initialCards && args.initialCards.length > 0) {
        for (const item of args.initialCards) {
          await convex.mutation(api.decks.addCard, {
            deckId,
            cardId: item.cardId as Id<"cards">,
            section: item.section ?? "main",
            quantity: item.quantity,
          });
          addedEntries += 1;
        }
      }

      return { ok: true, deckId, game, addedEntries };
    },
  });

  registerGatedTool(server, ctx, {
    name: "update_deck",
    title: "Update Deck Metadata & Setup",
    description:
      "Updates deck metadata (name, description, format, visibility, team collaboration, setup character/legends). Requires Pro subscription.",
    tier: "pro",
    annotations: { idempotentHint: true },
    inputSchema: {
      deckId: z.string().min(1),
      name: z.string().min(1).max(120).optional(),
      description: z.string().max(4000).optional(),
      format: z.string().nullable().optional(),
      subFormat: z.string().nullable().optional(),
      visibility: visibilitySchema.optional(),
      teamId: z.string().nullable().optional(),
      teamCollaboration: z.enum(["none", "team_viewable", "team_editable"]).optional(),
      imageCardId: z.string().nullable().optional(),
      setup: z
        .union([
          z.null(),
          z.object({
            game: z.literal("uvs"),
            startingCharacterId: z.string().nullable().optional(),
            selectedIdentity: z.string().nullable().optional(),
          }),
          z.object({
            game: z.literal("cyberpunk"),
            legendIds: z.array(z.string()).nullable().optional(),
          }),
        ])
        .optional(),
    },
    handler: async (args, { convex }) => {
      const setupPatch =
        args.setup === undefined
          ? undefined
          : args.setup === null
            ? null
            : args.setup.game === "uvs"
              ? {
                  game: "uvs" as const,
                  startingCharacterId:
                    args.setup.startingCharacterId === undefined
                      ? undefined
                      : args.setup.startingCharacterId === null
                        ? null
                        : (args.setup.startingCharacterId as Id<"cards">),
                  selectedIdentity: args.setup.selectedIdentity,
                }
              : {
                  game: "cyberpunk" as const,
                  legendIds:
                    args.setup.legendIds === undefined
                      ? undefined
                      : args.setup.legendIds === null
                        ? null
                        : (args.setup.legendIds as Id<"cards">[]),
                };

      await convex.mutation(api.decks.update, {
        deckId: args.deckId as Id<"decks">,
        name: args.name,
        description: args.description,
        format: args.format,
        subFormat: args.subFormat,
        visibility: args.visibility,
        teamId:
          args.teamId === undefined
            ? undefined
            : args.teamId === null
              ? null
              : (args.teamId as Id<"teams">),
        teamCollaboration: args.teamCollaboration,
        imageCardId:
          args.imageCardId === undefined
            ? undefined
            : args.imageCardId === null
              ? null
              : (args.imageCardId as Id<"cards">),
        setup: setupPatch,
      });

      return { ok: true, deckId: args.deckId };
    },
  });

  registerGatedTool(server, ctx, {
    name: "edit_deck_cards",
    title: "Batch Edit Deck Cards",
    description:
      "Applies one or more card edits (add, remove, or move between main/side/reference sections) to a deck in a single tool call, then returns the latest revision and validation summary. Requires Pro subscription.",
    tier: "pro",
    inputSchema: {
      deckId: z.string().min(1),
      expectedRevision: z
        .number()
        .int()
        .optional()
        .describe("Optional optimistic concurrency revision for team-editable decks."),
      operations: z
        .array(
          z.discriminatedUnion("action", [
            z.object({
              action: z.literal("add"),
              cardId: z.string().min(1),
              section: sectionSchema.optional(),
              quantity: z.number().int().min(1).max(99).optional(),
            }),
            z.object({
              action: z.literal("remove"),
              cardId: z.string().min(1),
              section: sectionSchema.optional(),
              quantity: z.number().int().min(1).max(99).optional(),
            }),
            z.object({
              action: z.literal("move"),
              cardId: z.string().min(1),
              fromSection: sectionSchema,
              toSection: sectionSchema,
              quantity: z.number().int().min(1).max(99).optional(),
            }),
          ]),
        )
        .min(1)
        .max(100),
    },
    handler: async (args, { convex }) => {
      const deckId = args.deckId as Id<"decks">;
      let currentRevision = args.expectedRevision;

      for (const op of args.operations) {
        if (op.action === "add") {
          const res = await convex.mutation(api.decks.addCard, {
            deckId,
            cardId: op.cardId as Id<"cards">,
            section: op.section ?? "main",
            quantity: op.quantity ?? 1,
            expectedRevision: currentRevision,
          });
          currentRevision = res.revision;
        } else if (op.action === "remove") {
          const res = await convex.mutation(api.decks.removeCard, {
            deckId,
            cardId: op.cardId as Id<"cards">,
            section: op.section ?? "main",
            quantity: op.quantity ?? 1,
            expectedRevision: currentRevision,
          });
          currentRevision = res.revision;
        } else {
          const res = await convex.mutation(api.decks.moveCard, {
            deckId,
            cardId: op.cardId as Id<"cards">,
            fromSection: op.fromSection,
            toSection: op.toSection,
            quantity: op.quantity ?? 1,
            expectedRevision: currentRevision,
          });
          currentRevision = res.revision;
        }
      }

      const validation = await convex
        .query(api.deckValidation.getDeckValidationSummary, { deckId })
        .catch(() => null);

      return {
        ok: true,
        deckId,
        appliedOperations: args.operations.length,
        revision: currentRevision,
        validation,
      };
    },
  });

  registerGatedTool(server, ctx, {
    name: "duplicate_deck",
    title: "Duplicate Deck",
    description:
      "Clones any accessible deck into the signed-in user's account. Requires Pro subscription.",
    tier: "pro",
    inputSchema: {
      deckId: z.string().min(1).describe("Source deck ID to clone."),
    },
    handler: async (args, { convex }) => {
      const newDeckId = await convex.mutation(api.decks.duplicate, {
        deckId: args.deckId as Id<"decks">,
      });
      return { ok: true, sourceDeckId: args.deckId, newDeckId };
    },
  });

  registerGatedTool(server, ctx, {
    name: "delete_deck",
    title: "Delete Deck",
    description:
      "Permanently deletes a deck owned by the signed-in user. Requires Pro subscription.",
    tier: "pro",
    annotations: { destructiveHint: true },
    inputSchema: {
      deckId: z.string().min(1).describe("Deck ID to permanently delete."),
    },
    handler: async (args, { convex }) => {
      await convex.mutation(api.decks.deleteDeck, {
        deckId: args.deckId as Id<"decks">,
      });
      return { ok: true, deletedDeckId: args.deckId };
    },
  });

  registerGatedTool(server, ctx, {
    name: "manage_deck_shares",
    title: "Manage Per-User Deck Shares",
    description:
      'Lists, invites a user by username, accepts a pending share invite, or revokes a shared user on a deck in "share" visibility mode. Requires Pro subscription.',
    tier: "pro",
    inputSchema: {
      action: z.enum(["list", "invite", "accept", "revoke"]),
      deckId: z.string().min(1),
      username: z.string().optional().describe('Target username when action is "invite".'),
      targetUserId: z.string().optional().describe('Target user ID when action is "revoke".'),
    },
    handler: async (args, { convex }) => {
      const deckId = args.deckId as Id<"decks">;
      if (args.action === "list") {
        const shares = await convex.query(api.deckShares.listForDeck, { deckId });
        return { deckId, shares };
      }
      if (args.action === "invite") {
        if (!args.username?.trim()) {
          throw new Error('username is required when action is "invite".');
        }
        await convex.mutation(api.deckShares.inviteUser, {
          deckId,
          username: args.username.trim(),
        });
        return { ok: true, action: "invite", deckId, username: args.username.trim() };
      }
      if (args.action === "accept") {
        await convex.mutation(api.deckShares.acceptInvite, { deckId });
        return { ok: true, action: "accept", deckId };
      }
      if (!args.targetUserId) {
        throw new Error('targetUserId is required when action is "revoke".');
      }
      await convex.mutation(api.deckShares.revokeUser, {
        deckId,
        targetUserId: args.targetUserId as Id<"users">,
      });
      return { ok: true, action: "revoke", deckId, targetUserId: args.targetUserId };
    },
  });

  registerGatedTool(server, ctx, {
    name: "import_deck",
    title: "Import Deck from Plain Text",
    description:
      "Parses a plain-text decklist (UVS Ultra or Cyberpunk format), resolves card names against the game's catalog, and creates a new deck (or adds cards to an existing deckId). Requires Pro subscription.",
    tier: "pro",
    inputSchema: {
      game: gameSchema,
      text: z.string().min(3).max(50000).describe("Plain-text decklist to import."),
      name: z.string().min(1).max(120).optional().describe("Deck name when creating a new deck."),
      deckId: z
        .string()
        .optional()
        .describe("Optional existing deck ID to import into instead of creating a new deck."),
      format: z.string().optional().describe("Optional format key when creating a new deck."),
      visibility: visibilitySchema.optional(),
    },
    handler: async (args, { convex }) => {
      const game = args.game ?? DEFAULT_GAME_ID;
      const mod = getSharedGameModule(game);
      if (mod.features.deckImportExport === false) {
        throw new Error(`Deck text import is not enabled for game "${game}".`);
      }

      const parsed = mod.deck.text.parse(args.text);
      const catalog = await loadCachedCatalog(convex, game);

      const nameIndex = catalog ? buildCardNameIndex(catalog) : null;
      const resolveCardByName = async (cardName: string): Promise<Doc<"cards"> | null> => {
        if (nameIndex) {
          return findCardByName(cardName, nameIndex);
        }
        const candidates = await convex.query(api.cards.searchCards, {
          game,
          query: cardName,
          searchTier: "name",
          limit: 10,
        });
        const localIdx = buildCardNameIndex(candidates);
        return findCardByName(cardName, localIdx);
      };

      const unresolved: string[] = [];
      let setup:
        | { game: "uvs"; startingCharacterId?: Id<"cards"> }
        | { game: "cyberpunk"; legendIds: Id<"cards">[] }
        | undefined;

      if (game === "uvs" && parsed.character) {
        const charCard = await resolveCardByName(parsed.character.name);
        if (charCard) {
          setup = { game: "uvs", startingCharacterId: charCard._id };
        } else {
          unresolved.push(`Character: ${parsed.character.name}`);
        }
      } else if (game === "cyberpunk" && parsed.setupCards && parsed.setupCards.length > 0) {
        const legendIds: Id<"cards">[] = [];
        for (const entry of parsed.setupCards) {
          const card = await resolveCardByName(entry.name);
          if (card) legendIds.push(card._id);
          else unresolved.push(`Legend: ${entry.name}`);
        }
        if (legendIds.length > 0) {
          setup = { game: "cyberpunk", legendIds };
        }
      }

      const targetDeckId: Id<"decks"> = args.deckId
        ? (args.deckId as Id<"decks">)
        : await convex.mutation(api.decks.create, {
            game,
            name: args.name ?? "Imported Deck",
            format: args.format,
            visibility: args.visibility,
            setup,
          });

      if (args.deckId && setup) {
        await convex.mutation(api.decks.update, {
          deckId: targetDeckId,
          setup,
        });
      }

      let importedMain = 0;
      let importedSide = 0;

      for (const line of parsed.main) {
        const card = await resolveCardByName(line.name);
        if (!card) {
          unresolved.push(`Main: ${line.name}`);
          continue;
        }
        await convex.mutation(api.decks.addCard, {
          deckId: targetDeckId,
          cardId: card._id,
          section: "main",
          quantity: line.quantity,
        });
        importedMain += line.quantity;
      }

      if (mod.features.sideboard) {
        for (const line of parsed.side) {
          const card = await resolveCardByName(line.name);
          if (!card) {
            unresolved.push(`Side: ${line.name}`);
            continue;
          }
          await convex.mutation(api.decks.addCard, {
            deckId: targetDeckId,
            cardId: card._id,
            section: "side",
            quantity: line.quantity,
          });
          importedSide += line.quantity;
        }
      }

      return {
        ok: true,
        deckId: targetDeckId,
        importedMain,
        importedSide,
        unresolvedCount: unresolved.length,
        unresolved,
      };
    },
  });
}
