import { query, mutation, type MutationCtx, type QueryCtx } from "./_generated/server";
import { v } from "convex/values";
import { getAuthUserId } from "@convex-dev/auth/server";
import type { Doc, Id } from "./_generated/dataModel";
import { cardValidator, collectionEntryValidator, gameIdValidator } from "./validators";
import { requireAuth, requireUserCanPostContent } from "./utils/validation";
import type { GameId } from "../shared/games/types";
import { docGame, gameValuesWithLegacy, isDocInGame, withResolvedGame } from "./lib/gameScope";

/** Most copies of one printing a collection row can hold. */
export const MAX_COLLECTION_QUANTITY = 9999;
/** Most distinct printings one bulk add (a scan session) can carry. */
const MAX_BULK_ITEMS = 300;

const ownedRowValidator = v.object({
  _id: v.id("collections"),
  cardId: v.id("cards"),
  oracleId: v.optional(v.string()),
  quantity: v.number(),
  tradeQuantity: v.number(),
});

/** The viewer's collection rows for one game (rows written before the game backfill count as the default game). */
async function listGameRows(ctx: QueryCtx, userId: Id<"users">, game: GameId) {
  const rows: Doc<"collections">[] = [];
  for (const value of gameValuesWithLegacy(game)) {
    rows.push(
      ...(await ctx.db
        .query("collections")
        .withIndex("by_user_and_game", (q) => q.eq("userId", userId).eq("game", value))
        .collect()),
    );
  }
  return rows;
}

function clampQuantity(quantity: number): number {
  if (!Number.isFinite(quantity)) throw new Error("Quantity must be a number");
  return Math.min(MAX_COLLECTION_QUANTITY, Math.max(0, Math.floor(quantity)));
}

async function getOwnedRow(ctx: QueryCtx, userId: Id<"users">, cardId: Id<"cards">) {
  return await ctx.db
    .query("collections")
    .withIndex("by_user_and_card", (q) => q.eq("userId", userId).eq("cardId", cardId))
    .first();
}

/** The front-face card a collection row may point at, scoped to `game`. */
async function requireCollectibleCard(ctx: QueryCtx, cardId: Id<"cards">, game: GameId) {
  const card = await ctx.db.get(cardId);
  if (!isDocInGame(card, game)) throw new Error("Card not found");
  if (card.isFrontFace === false) {
    throw new Error("Cannot add a back-face card to a collection. Add the front face instead.");
  }
  return card;
}

/** Sets the absolute quantity for one printing, creating or deleting the row as needed. */
async function writeQuantity(
  ctx: MutationCtx,
  userId: Id<"users">,
  game: GameId,
  cardId: Id<"cards">,
  quantity: number,
) {
  const next = clampQuantity(quantity);
  const existing = await getOwnedRow(ctx, userId, cardId);

  if (next === 0) {
    if (existing) await ctx.db.delete(existing._id);
    return 0;
  }

  if (existing) {
    const trade = Math.min(existing.tradeQuantity ?? 0, next);
    await ctx.db.patch(existing._id, { quantity: next, tradeQuantity: trade, game });
    return next;
  }

  const card = await requireCollectibleCard(ctx, cardId, game);
  await ctx.db.insert("collections", {
    userId,
    game,
    cardId,
    oracleId: card.oracleId,
    quantity: next,
    tradeQuantity: 0,
  });
  return next;
}

/** Lean rows for the signed-in user. Empty when signed out so a provider can always subscribe. */
export const listOwned = query({
  args: { game: v.optional(gameIdValidator) },
  returns: v.array(ownedRowValidator),
  handler: async (ctx, rawArgs) => {
    const args = withResolvedGame(rawArgs);
    const userId = await getAuthUserId(ctx);
    if (!userId) return [];
    const rows = await listGameRows(ctx, userId, args.game);
    return rows.map((row) => ({
      _id: row._id,
      cardId: row.cardId,
      oracleId: row.oracleId,
      quantity: row.quantity,
      tradeQuantity: Math.min(row.tradeQuantity ?? 0, row.quantity),
    }));
  },
});

export const setQuantity = mutation({
  args: {
    game: v.optional(gameIdValidator),
    cardId: v.id("cards"),
    quantity: v.number(),
  },
  returns: v.number(),
  handler: async (ctx, rawArgs) => {
    const args = withResolvedGame(rawArgs);
    const userId = await requireAuth(ctx);
    await requireUserCanPostContent(ctx, userId);
    return await writeQuantity(ctx, userId, args.game, args.cardId, args.quantity);
  },
});

export const adjustQuantity = mutation({
  args: {
    game: v.optional(gameIdValidator),
    cardId: v.id("cards"),
    delta: v.number(),
  },
  returns: v.number(),
  handler: async (ctx, rawArgs) => {
    const args = withResolvedGame(rawArgs);
    const userId = await requireAuth(ctx);
    await requireUserCanPostContent(ctx, userId);
    const existing = await getOwnedRow(ctx, userId, args.cardId);
    return await writeQuantity(
      ctx,
      userId,
      args.game,
      args.cardId,
      (existing?.quantity ?? 0) + Math.trunc(args.delta),
    );
  },
});

/** Adds copies of several printings at once (a bulk-scan session). */
export const addMany = mutation({
  args: {
    game: v.optional(gameIdValidator),
    items: v.array(v.object({ cardId: v.id("cards"), quantity: v.number() })),
  },
  returns: v.object({ printings: v.number(), copies: v.number() }),
  handler: async (ctx, rawArgs) => {
    const args = withResolvedGame(rawArgs);
    const userId = await requireAuth(ctx);
    await requireUserCanPostContent(ctx, userId);
    if (args.items.length > MAX_BULK_ITEMS) {
      throw new Error(`Add at most ${MAX_BULK_ITEMS} printings at a time`);
    }

    const merged = new Map<Id<"cards">, number>();
    for (const item of args.items) {
      const qty = Math.floor(item.quantity);
      if (!Number.isFinite(qty) || qty < 1) continue;
      merged.set(item.cardId, (merged.get(item.cardId) ?? 0) + qty);
    }

    let copies = 0;
    for (const [cardId, qty] of merged) {
      const existing = await getOwnedRow(ctx, userId, cardId);
      const before = existing?.quantity ?? 0;
      const after = await writeQuantity(ctx, userId, args.game, cardId, before + qty);
      copies += after - before;
    }
    return { printings: merged.size, copies };
  },
});

/** Sets how many copies of a printing are offered in the trade binder (capped at the copies owned). */
export const setTradeQuantity = mutation({
  args: {
    cardId: v.id("cards"),
    tradeQuantity: v.number(),
  },
  returns: v.number(),
  handler: async (ctx, args) => {
    const userId = await requireAuth(ctx);
    await requireUserCanPostContent(ctx, userId);
    const row = await getOwnedRow(ctx, userId, args.cardId);
    if (!row) throw new Error("Add the card to your collection before putting it in the binder");
    const next = Math.min(row.quantity, clampQuantity(args.tradeQuantity));
    await ctx.db.patch(row._id, { tradeQuantity: next });
    return next;
  },
});

/** Removes a printing from the collection entirely. */
export const removeCard = mutation({
  args: { cardId: v.id("cards") },
  returns: v.null(),
  handler: async (ctx, args) => {
    const userId = await requireAuth(ctx);
    await requireUserCanPostContent(ctx, userId);
    const row = await getOwnedRow(ctx, userId, args.cardId);
    if (row) await ctx.db.delete(row._id);
    return null;
  },
});

/**
 * Per-deck shortfall for the viewer's decks in one game. A deck's need for a card is its
 * main + side copies; any owned printing of the same card (same `oracleId`) fills it.
 * Reference-section cards are not built into the deck, so they never count.
 */
export const getDeckNeeds = query({
  args: { game: v.optional(gameIdValidator) },
  returns: v.array(
    v.object({
      deckId: v.id("decks"),
      deckName: v.string(),
      format: v.optional(v.string()),
      entries: v.array(
        v.object({
          cardId: v.id("cards"),
          oracleId: v.optional(v.string()),
          required: v.number(),
          owned: v.number(),
        }),
      ),
    }),
  ),
  handler: async (ctx, rawArgs) => {
    const args = withResolvedGame(rawArgs);
    const userId = await getAuthUserId(ctx);
    if (!userId) return [];

    const ownedByKey = new Map<string, number>();
    for (const row of await listGameRows(ctx, userId, args.game)) {
      const key = row.oracleId ?? row.cardId;
      ownedByKey.set(key, (ownedByKey.get(key) ?? 0) + row.quantity);
    }

    const decks = (
      await ctx.db
        .query("decks")
        .withIndex("by_user", (q) => q.eq("userId", userId))
        .collect()
    ).filter((deck) => docGame(deck) === args.game);

    const oracleCache = new Map<Id<"cards">, string | undefined>();
    const oracleOf = async (cardId: Id<"cards">) => {
      if (!oracleCache.has(cardId)) {
        oracleCache.set(cardId, (await ctx.db.get(cardId))?.oracleId);
      }
      return oracleCache.get(cardId);
    };

    const result = [];
    for (const deck of decks) {
      const required = new Map<Id<"cards">, number>();
      for (const [ids, quantities] of [
        [deck.mainCardIds, deck.mainQuantities],
        [deck.sideCardIds, deck.sideQuantities],
      ] as const) {
        for (const cardId of ids) {
          const qty = quantities[cardId] ?? 0;
          if (qty > 0) required.set(cardId, (required.get(cardId) ?? 0) + qty);
        }
      }

      // Different printings of one card in a deck share the same owned pool.
      const byKey = new Map<string, { cardId: Id<"cards">; oracleId?: string; required: number }>();
      for (const [cardId, qty] of required) {
        const oracleId = await oracleOf(cardId);
        const key = oracleId ?? cardId;
        const entry = byKey.get(key);
        if (entry) entry.required += qty;
        else byKey.set(key, { cardId, oracleId, required: qty });
      }

      result.push({
        deckId: deck._id,
        deckName: deck.name,
        format: deck.format,
        entries: [...byKey.entries()].map(([key, entry]) => ({
          ...entry,
          owned: ownedByKey.get(key) ?? 0,
        })),
      });
    }
    return result;
  },
});

// Id-based API kept for the MCP collection tools (src/lib/mcp/tools/collection.ts).
async function requireCollectionOwner(ctx: QueryCtx, userId: Id<"users">) {
  const viewer = await requireAuth(ctx);
  if (viewer !== userId) {
    throw new Error("Not authorized");
  }
  return viewer;
}

export const listByUser = query({
  args: {
    game: v.optional(gameIdValidator),
    userId: v.id("users"),
    search: v.optional(v.string()),
    rarity: v.optional(v.array(v.string())),
    set: v.optional(v.array(v.string())),
  },
  returns: v.array(
    v.object({
      _id: v.id("collections"),
      _creationTime: v.number(),
      userId: v.id("users"),
      cardId: v.id("cards"),
      quantity: v.number(),
      condition: v.optional(v.string()),
      isFoil: v.optional(v.boolean()),
      game: v.optional(gameIdValidator),
      card: v.union(cardValidator, v.null()),
    })
  ),
  handler: async (ctx, rawArgs) => {
    const args = withResolvedGame(rawArgs);
    await requireCollectionOwner(ctx, args.userId);

    const entries = await listGameRows(ctx, args.userId, args.game);

    const entriesWithCards = await Promise.all(
      entries.map(async (entry) => {
        const card = await ctx.db.get(entry.cardId);
        return { ...entry, card };
      })
    );

    let filtered = entriesWithCards.filter(
      (entry) => entry.card && entry.card.isFrontFace !== false
    );

    if (args.search) {
      const searchLower = args.search.toLowerCase();
      filtered = filtered.filter(
        (entry) =>
          entry.card && entry.card.name.toLowerCase().includes(searchLower)
      );
    }

    if (args.rarity && args.rarity.length > 0) {
      filtered = filtered.filter(
        (entry) =>
          entry.card && entry.card.rarity && args.rarity!.includes(entry.card.rarity)
      );
    }

    if (args.set && args.set.length > 0) {
      filtered = filtered.filter(
        (entry) => entry.card?.setCode && args.set!.includes(entry.card.setCode)
      );
    }

    return filtered;
  },
});

export const getByUserAndCard = query({
  args: {
    game: v.optional(gameIdValidator),
    userId: v.id("users"),
    cardId: v.id("cards"),
  },
  returns: v.union(collectionEntryValidator, v.null()),
  handler: async (ctx, rawArgs) => {
    const args = withResolvedGame(rawArgs);
    await requireCollectionOwner(ctx, args.userId);
    // `cardId` already implies the game; the check keeps other games' cards out of this host.
    const entry = await ctx.db
      .query("collections")
      .withIndex("by_user_and_card", (q) =>
        q.eq("userId", args.userId).eq("cardId", args.cardId)
      )
      .first();
    return isDocInGame(entry, args.game) ? entry : null;
  },
});

export const addToCollection = mutation({
  args: {
    game: v.optional(gameIdValidator),
    cardId: v.id("cards"),
    quantity: v.optional(v.number()),
    condition: v.optional(v.string()),
    isFoil: v.optional(v.boolean()),
  },
  returns: v.id("collections"),
  handler: async (ctx, rawArgs) => {
    const args = withResolvedGame(rawArgs);
    const userId = await requireAuth(ctx);
    await requireUserCanPostContent(ctx, userId);

    const card = await ctx.db.get(args.cardId);
    if (!isDocInGame(card, args.game)) throw new Error("Card not found");
    if (card.isFrontFace === false) {
      throw new Error("Cannot add back-face card to collection. Add the front face instead.");
    }

    const existing = await ctx.db
      .query("collections")
      .withIndex("by_user_and_card", (q) =>
        q.eq("userId", userId).eq("cardId", args.cardId)
      )
      .first();

    if (existing) {
      await ctx.db.patch(existing._id, {
        quantity: existing.quantity + (args.quantity ?? 1),
        game: args.game,
      });
      return existing._id;
    }

    return await ctx.db.insert("collections", {
      game: args.game,
      userId,
      cardId: args.cardId,
      oracleId: card.oracleId,
      tradeQuantity: 0,
      quantity: args.quantity ?? 1,
      condition: args.condition,
      isFoil: args.isFoil,
    });
  },
});

export const updateQuantity = mutation({
  args: {
    collectionId: v.id("collections"),
    quantity: v.number(),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const userId = await requireAuth(ctx);
    await requireUserCanPostContent(ctx, userId);

    const entry = await ctx.db.get(args.collectionId);
    if (!entry) throw new Error("Collection entry not found");
    if (entry.userId !== userId) throw new Error("Not authorized");

    if (args.quantity <= 0) {
      await ctx.db.delete(args.collectionId);
    } else {
      await ctx.db.patch(args.collectionId, { quantity: args.quantity });
    }
    return null;
  },
});

export const removeFromCollection = mutation({
  args: {
    collectionId: v.id("collections"),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const userId = await requireAuth(ctx);
    await requireUserCanPostContent(ctx, userId);

    const entry = await ctx.db.get(args.collectionId);
    if (!entry) throw new Error("Collection entry not found");
    if (entry.userId !== userId) throw new Error("Not authorized");

    await ctx.db.delete(args.collectionId);
    return null;
  },
});

export const getCollectionStats = query({
  args: {
    game: v.optional(gameIdValidator),
    userId: v.id("users"),
  },
  returns: v.object({
    totalCards: v.number(),
    uniqueCards: v.number(),
    byRarity: v.record(v.string(), v.number()),
    bySet: v.record(v.string(), v.number()),
  }),
  handler: async (ctx, rawArgs) => {
    const args = withResolvedGame(rawArgs);
    await requireCollectionOwner(ctx, args.userId);

    const entries = await listGameRows(ctx, args.userId, args.game);

    let totalCards = 0;
    const byRarity: Record<string, number> = {};
    const bySet: Record<string, number> = {};

    for (const entry of entries) {
      totalCards += entry.quantity;
      const card = await ctx.db.get(entry.cardId);
      if (card && card.isFrontFace !== false) {
        if (card.rarity) {
          byRarity[card.rarity] = (byRarity[card.rarity] ?? 0) + entry.quantity;
        }
        if (card.setCode) {
          bySet[card.setCode] = (bySet[card.setCode] ?? 0) + entry.quantity;
        }
      }
    }

    return {
      totalCards,
      uniqueCards: entries.length,
      byRarity,
      bySet,
    };
  },
});
