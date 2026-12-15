import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { api } from "../../../../convex/_generated/api";
import type { Id } from "../../../../convex/_generated/dataModel";
import { DEFAULT_GAME_ID } from "@shared/games/types";
import { getSharedGameModule } from "@shared/games/registry";
import { summarizeCard } from "../catalog-cache";
import { gameSchema, registerGatedTool, type McpRequestContext } from "../types";
import { CARD_GALLERY_APP_URI } from "../ui/apps";

export function registerCollectionTools(server: McpServer, ctx: McpRequestContext): void {
  registerGatedTool(server, ctx, {
    name: "get_collection",
    title: "Get My Card Collection",
    description:
      "Lists cards in the signed-in user's personal collection (with optional search/rarity/set filters) plus summary statistics.",
    tier: "free",
    uiResourceUri: CARD_GALLERY_APP_URI,
    inputSchema: {
      game: gameSchema,
      search: z.string().optional().describe("Filter owned cards by name."),
      rarity: z.array(z.string()).optional().describe("Filter by rarities."),
      set: z.array(z.string()).optional().describe("Filter by set codes."),
      limit: z.number().int().min(1).max(100).optional().describe("Max entries to return (default 50)."),
      offset: z.number().int().min(0).optional().describe("Pagination offset (default 0)."),
    },
    handler: async (args, { convex, userId }) => {
      const game = args.game ?? DEFAULT_GAME_ID;
      if (!getSharedGameModule(game).features.collection) {
        throw new Error(`Collection tracking is not enabled for game "${game}".`);
      }

      const [entries, stats] = await Promise.all([
        convex.query(api.collections.listByUser, {
          game,
          userId,
          search: args.search,
          rarity: args.rarity,
          set: args.set,
        }),
        convex.query(api.collections.getCollectionStats, { game, userId }),
      ]);

      const limit = args.limit ?? 50;
      const offset = args.offset ?? 0;
      const page = entries.slice(offset, offset + limit).map((entry) => ({
        collectionId: entry._id,
        cardId: entry.cardId,
        quantity: entry.quantity,
        condition: entry.condition,
        isFoil: entry.isFoil,
        card: entry.card ? summarizeCard(entry.card, false) : null,
      }));

      return {
        game,
        stats,
        totalEntries: entries.length,
        offset,
        limit,
        hasMore: offset + page.length < entries.length,
        entries: page,
      };
    },
  });

  registerGatedTool(server, ctx, {
    name: "update_collection",
    title: "Update Card Collection",
    description:
      "Batch adds cards, updates owned quantities, or removes entries from the user's card collection. Requires Pro subscription.",
    tier: "pro",
    inputSchema: {
      game: gameSchema,
      operations: z
        .array(
          z.discriminatedUnion("action", [
            z.object({
              action: z.literal("add"),
              cardId: z.string().min(1),
              quantity: z.number().int().min(1).optional(),
              condition: z.string().optional(),
              isFoil: z.boolean().optional(),
            }),
            z.object({
              action: z.literal("set_quantity"),
              collectionId: z.string().min(1),
              quantity: z.number().int().min(0),
            }),
            z.object({
              action: z.literal("remove"),
              collectionId: z.string().min(1),
            }),
          ]),
        )
        .min(1)
        .max(50),
    },
    handler: async (args, { convex, userId }) => {
      const game = args.game ?? DEFAULT_GAME_ID;
      if (!getSharedGameModule(game).features.collection) {
        throw new Error(`Collection tracking is not enabled for game "${game}".`);
      }

      const results: Array<{ index: number; action: string; ok: boolean; collectionId?: string }> =
        [];

      for (let i = 0; i < args.operations.length; i++) {
        const op = args.operations[i]!;
        if (op.action === "add") {
          const collectionId = await convex.mutation(api.collections.addToCollection, {
            game,
            cardId: op.cardId as Id<"cards">,
            quantity: op.quantity,
            condition: op.condition,
            isFoil: op.isFoil,
          });
          results.push({ index: i, action: op.action, ok: true, collectionId: String(collectionId) });
        } else if (op.action === "set_quantity") {
          await convex.mutation(api.collections.updateQuantity, {
            collectionId: op.collectionId as Id<"collections">,
            quantity: op.quantity,
          });
          results.push({ index: i, action: op.action, ok: true, collectionId: op.collectionId });
        } else {
          await convex.mutation(api.collections.removeFromCollection, {
            collectionId: op.collectionId as Id<"collections">,
          });
          results.push({ index: i, action: op.action, ok: true, collectionId: op.collectionId });
        }
      }

      const stats = await convex.query(api.collections.getCollectionStats, { game, userId });
      return { ok: true, applied: results.length, results, stats };
    },
  });
}
