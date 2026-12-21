import { query, mutation } from "./_generated/server";
import { v } from "convex/values";
import { getAuthUserId } from "@convex-dev/auth/server";
import { gameIdValidator } from "./validators";
import { requireAdmin } from "./utils/validation";
import { gameValuesWithLegacy, withResolvedGame } from "./lib/gameScope";

const MAX_IMPORT_ITEMS = 400;
const MAX_CENTS = 100_000_000;

/**
 * Market price (integer cents) for each printing in the viewer's collection.
 * Cards without a price row are simply absent; the UI treats them as unpriced.
 */
export const listOwnedPrices = query({
  args: { game: v.optional(gameIdValidator) },
  returns: v.array(
    v.object({
      cardId: v.id("cards"),
      marketCents: v.number(),
      lowCents: v.optional(v.number()),
      updatedAt: v.number(),
    }),
  ),
  handler: async (ctx, rawArgs) => {
    const args = withResolvedGame(rawArgs);
    const userId = await getAuthUserId(ctx);
    if (!userId) return [];

    const prices = [];
    for (const value of gameValuesWithLegacy(args.game)) {
      const rows = await ctx.db
        .query("collections")
        .withIndex("by_user_and_game", (q) => q.eq("userId", userId).eq("game", value))
        .collect();
      for (const row of rows) {
        const price = await ctx.db
          .query("cardPrices")
          .withIndex("by_card", (q) => q.eq("cardId", row.cardId))
          .first();
        if (price) {
          prices.push({
            cardId: row.cardId,
            marketCents: price.marketCents,
            lowCents: price.lowCents,
            updatedAt: price.updatedAt,
          });
        }
      }
    }
    return prices;
  },
});

/**
 * Admin import: prices keyed by `setCode` + `collectorNumber`, applied to every front-face printing
 * with that key. Re-importing a key overwrites its price. Works for every game.
 */
export const importPrices = mutation({
  args: {
    game: v.optional(gameIdValidator),
    source: v.string(),
    items: v.array(
      v.object({
        setCode: v.string(),
        collectorNumber: v.string(),
        marketCents: v.number(),
        lowCents: v.optional(v.number()),
      }),
    ),
  },
  returns: v.object({ matched: v.number(), unmatched: v.number() }),
  handler: async (ctx, rawArgs) => {
    const args = withResolvedGame(rawArgs);
    await requireAdmin(ctx);
    if (args.items.length > MAX_IMPORT_ITEMS) {
      throw new Error(`Import at most ${MAX_IMPORT_ITEMS} prices per call`);
    }

    const now = Date.now();
    let matched = 0;
    let unmatched = 0;

    for (const item of args.items) {
      if (!Number.isFinite(item.marketCents) || item.marketCents < 0 || item.marketCents > MAX_CENTS) {
        unmatched += 1;
        continue;
      }
      const marketCents = Math.round(item.marketCents);
      const lowCents =
        item.lowCents !== undefined && Number.isFinite(item.lowCents) && item.lowCents >= 0
          ? Math.round(item.lowCents)
          : undefined;

      const cards = (
        await ctx.db
          .query("cards")
          .withIndex("by_game_and_setCode_and_collectorNumber", (q) =>
            q
              .eq("game", args.game)
              .eq("setCode", item.setCode)
              .eq("collectorNumber", item.collectorNumber),
          )
          .collect()
      ).filter((card) => card.isFrontFace !== false);

      if (cards.length === 0) {
        unmatched += 1;
        continue;
      }
      matched += 1;

      for (const card of cards) {
        const existing = await ctx.db
          .query("cardPrices")
          .withIndex("by_card", (q) => q.eq("cardId", card._id))
          .first();
        const row = {
          game: args.game,
          cardId: card._id,
          marketCents,
          lowCents,
          source: args.source,
          updatedAt: now,
        };
        if (existing) await ctx.db.replace(existing._id, row);
        else await ctx.db.insert("cardPrices", row);
      }
    }
    return { matched, unmatched };
  },
});
