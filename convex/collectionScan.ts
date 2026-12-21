import { action, internalMutation, internalQuery } from "./_generated/server";
import { internal } from "./_generated/api";
import { getAuthUserId } from "@convex-dev/auth/server";
import { v } from "convex/values";
import type { Id } from "./_generated/dataModel";
import { gameIdValidator } from "./validators";
import { withResolvedGame } from "./lib/gameScope";
import { getSharedGameModule } from "../shared/games/registry";
import { rateLimiter } from "./rateLimit";
import { toPublicCardImageUrl } from "./publicCardUrls";

const SCAN_MODEL = "gpt-4o-mini";
/** A 640px JPEG frame is ~60KB; anything past this is not a camera frame. */
const MAX_IMAGE_DATA_URL_LENGTH = 1_500_000;
const MAX_CANDIDATES = 5;

export type ScanCandidate = {
  cardId: Id<"cards">;
  name: string;
  imageUrl?: string;
  setCode?: string;
  setName?: string;
  collectorNumber?: string;
  rarity?: string;
  oracleId?: string;
  isVariant?: boolean;
};

type ScanResult = {
  read: { name?: string; setCode?: string; collectorNumber?: string };
  candidates: ScanCandidate[];
};

const candidateValidator = v.object({
  cardId: v.id("cards"),
  name: v.string(),
  imageUrl: v.optional(v.string()),
  setCode: v.optional(v.string()),
  setName: v.optional(v.string()),
  collectorNumber: v.optional(v.string()),
  rarity: v.optional(v.string()),
  oracleId: v.optional(v.string()),
  isVariant: v.optional(v.boolean()),
});

export const claimScanBudget = internalMutation({
  args: { userId: v.id("users") },
  returns: v.null(),
  handler: async (ctx, args) => {
    await rateLimiter.limit(ctx, "collectionScanUser", { key: args.userId, throws: true });
    return null;
  },
});

/** Cards of `game` that match what the camera read: printing key first, then the printed name. */
export const matchCandidates = internalQuery({
  args: {
    game: gameIdValidator,
    name: v.optional(v.string()),
    setCode: v.optional(v.string()),
    collectorNumber: v.optional(v.string()),
  },
  returns: v.array(candidateValidator),
  handler: async (ctx, args) => {
    const found = new Map<Id<"cards">, ReturnType<typeof toCandidate>>();

    if (args.setCode && args.collectorNumber) {
      const exact = await ctx.db
        .query("cards")
        .withIndex("by_game_and_setCode_and_collectorNumber", (q) =>
          q
            .eq("game", args.game)
            .eq("setCode", args.setCode!.toUpperCase())
            .eq("collectorNumber", args.collectorNumber!),
        )
        .take(MAX_CANDIDATES);
      for (const card of exact) {
        if (card.isFrontFace !== false) found.set(card._id, toCandidate(card));
      }
    }

    const name = args.name?.trim();
    if (name && found.size < MAX_CANDIDATES) {
      const hits = await ctx.db
        .query("cards")
        .withSearchIndex("search_tier1_name", (q) =>
          q.search("searchName", name.toLowerCase()).eq("game", args.game),
        )
        .take(12);
      const lowered = name.toLowerCase();
      // Exact-name hits first, then the closest remaining matches.
      hits.sort((a, b) => Number(b.name.toLowerCase() === lowered) - Number(a.name.toLowerCase() === lowered));
      for (const card of hits) {
        if (found.size >= MAX_CANDIDATES) break;
        if (card.isFrontFace !== false) found.set(card._id, toCandidate(card));
      }
    }
    return [...found.values()];
  },
});

function toCandidate(card: {
  _id: Id<"cards">;
  name: string;
  imageUrl?: string;
  setCode?: string;
  setName?: string;
  collectorNumber?: string;
  rarity?: string;
  oracleId?: string;
  isVariant?: boolean;
}) {
  return {
    cardId: card._id,
    name: card.name,
    imageUrl: toPublicCardImageUrl(card.imageUrl),
    setCode: card.setCode,
    setName: card.setName,
    collectorNumber: card.collectorNumber,
    rarity: card.rarity,
    oracleId: card.oracleId,
    isVariant: card.isVariant,
  };
}

function readString(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

/**
 * Identifies one card from a camera frame. The model only transcribes the printed name and the
 * set code / collector number; the match against the catalog happens on our side, so a wrong
 * read yields "no match" rather than a made-up card.
 */
export const identifyCard = action({
  args: {
    game: v.optional(gameIdValidator),
    imageDataUrl: v.string(),
  },
  returns: v.object({
    read: v.object({
      name: v.optional(v.string()),
      setCode: v.optional(v.string()),
      collectorNumber: v.optional(v.string()),
    }),
    candidates: v.array(candidateValidator),
  }),
  handler: async (ctx, rawArgs): Promise<ScanResult> => {
    const args = withResolvedGame(rawArgs);
    const userId = await getAuthUserId(ctx);
    if (!userId) throw new Error("Not authenticated");
    if (
      !args.imageDataUrl.startsWith("data:image/") ||
      args.imageDataUrl.length > MAX_IMAGE_DATA_URL_LENGTH
    ) {
      throw new Error("Invalid scan image");
    }
    await ctx.runMutation(internal.collectionScan.claimScanBudget, { userId });

    const apiKey = process.env.OPENAI_API_KEY?.trim();
    if (!apiKey) throw new Error("Card scanning is not configured");

    const gameName = getSharedGameModule(args.game).displayName;
    const response = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({
        model: SCAN_MODEL,
        temperature: 0,
        response_format: { type: "json_object" },
        messages: [
          {
            role: "system",
            content: `You read one ${gameName} trading card from a photo. Return ONLY JSON: {"name": string|null, "setCode": string|null, "collectorNumber": string|null}. "name" is the card title exactly as printed. "setCode" and "collectorNumber" are the set code and card number printed near the card's edge (often a line like "SET 012/200"; collectorNumber is the number part you read, without the "/total"). Use null for anything you cannot read confidently. If no single card is clearly visible, return all nulls. Never guess.`,
          },
          {
            role: "user",
            content: [
              { type: "text", text: "Read this card." },
              { type: "image_url", image_url: { url: args.imageDataUrl, detail: "auto" } },
            ],
          },
        ],
      }),
    });
    if (!response.ok) throw new Error(`Scan failed (${response.status})`);

    const json = (await response.json()) as { choices?: Array<{ message?: { content?: string } }> };
    let parsed: Record<string, unknown> = {};
    try {
      parsed = JSON.parse(json.choices?.[0]?.message?.content ?? "{}") as Record<string, unknown>;
    } catch {
      parsed = {};
    }

    const read = {
      name: readString(parsed.name),
      setCode: readString(parsed.setCode)?.toUpperCase(),
      collectorNumber: readString(parsed.collectorNumber)?.replace(/^0+(?=\d)/, ""),
    };
    if (!read.name && !(read.setCode && read.collectorNumber)) {
      return { read, candidates: [] };
    }

    const candidates: ScanCandidate[] = await ctx.runQuery(internal.collectionScan.matchCandidates, {
      game: args.game,
      ...read,
    });
    return { read, candidates };
  },
});
