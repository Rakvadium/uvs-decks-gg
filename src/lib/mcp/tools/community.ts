import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { api } from "../../../../convex/_generated/api";
import type { Id } from "../../../../convex/_generated/dataModel";
import { DEFAULT_GAME_ID } from "@shared/games/types";
import { getSharedGameModule } from "@shared/games/registry";
import { gameSchema, registerGatedTool, type McpRequestContext } from "../types";

export function registerCommunityTools(server: McpServer, ctx: McpRequestContext): void {
  registerGatedTool(server, ctx, {
    name: "get_user_profile",
    title: "Get Player Profile & Social Stats",
    description:
      "Fetches a player's public profile, follower/following counts, follow status, and game stats.",
    tier: "free",
    inputSchema: {
      game: gameSchema,
      userId: z.string().min(1).describe("Target user ID."),
      includeFollowLists: z
        .boolean()
        .optional()
        .describe("Include follower and following user lists (default false)."),
    },
    handler: async (args, { convex, userId }) => {
      const targetId = args.userId as Id<"users">;
      const [profile, stats, isFollowing] = await Promise.all([
        convex.query(api.user.getById, { userId: targetId }),
        convex.query(api.social.getUserStats, { userId: targetId }),
        convex
          .query(api.social.isFollowing, { followerId: userId, followingId: targetId })
          .catch(() => false),
      ]);
      if (!profile) {
        throw new Error(`User not found: ${args.userId}`);
      }
      if (!args.includeFollowLists) {
        return { profile, stats, isFollowing };
      }
      const [followers, following] = await Promise.all([
        convex.query(api.social.getFollowers, { userId: targetId }),
        convex.query(api.social.getFollowing, { userId: targetId }),
      ]);
      return { profile, stats, isFollowing, followers, following };
    },
  });

  registerGatedTool(server, ctx, {
    name: "list_liked_decks",
    title: "List Liked Decks",
    description: "Lists decks liked by the signed-in user (or another specified userId).",
    tier: "free",
    inputSchema: {
      game: gameSchema,
      userId: z.string().optional().describe("Optional userId (defaults to signed-in user)."),
    },
    handler: async (args, { convex, userId }) => {
      const decks = await convex.query(api.social.getUserLikedDecks, {
        userId: (args.userId as Id<"users"> | undefined) ?? userId,
      });
      return { count: decks.length, decks };
    },
  });

  registerGatedTool(server, ctx, {
    name: "social_actions",
    title: "Like/Unlike Decks or Follow/Unfollow Players",
    description:
      "Likes or unlikes a deck, or follows/unfollows another user. Requires Pro subscription.",
    tier: "pro",
    inputSchema: {
      action: z.enum(["like_deck", "unlike_deck", "follow_user", "unfollow_user"]),
      deckId: z.string().optional().describe("Required for like_deck / unlike_deck."),
      userId: z.string().optional().describe("Required for follow_user / unfollow_user."),
    },
    handler: async (args, { convex }) => {
      if (args.action === "like_deck" || args.action === "unlike_deck") {
        if (!args.deckId) throw new Error("deckId is required.");
        const deckId = args.deckId as Id<"decks">;
        if (args.action === "like_deck") {
          await convex.mutation(api.social.likeDeck, { deckId });
        } else {
          await convex.mutation(api.social.unlikeDeck, { deckId });
        }
        const likeCount = await convex.query(api.social.getDeckLikeCount, { deckId });
        return { ok: true, action: args.action, deckId, likeCount };
      }

      if (!args.userId) throw new Error("userId is required.");
      const targetId = args.userId as Id<"users">;
      if (args.action === "follow_user") {
        await convex.mutation(api.social.followUser, { followingId: targetId });
      } else {
        await convex.mutation(api.social.unfollowUser, { followingId: targetId });
      }
      const followerCount = await convex.query(api.social.getFollowerCount, {
        userId: targetId,
      });
      return { ok: true, action: args.action, userId: targetId, followerCount };
    },
  });

  registerGatedTool(server, ctx, {
    name: "list_tier_lists",
    title: "Browse or Inspect Tier Lists",
    description:
      'Browses public community tier lists ("public"), your own tier lists ("mine"), or inspects a single tier list detail when tierListId is provided.',
    tier: "free",
    inputSchema: {
      game: gameSchema,
      scope: z.enum(["public", "mine"]).optional().describe('Defaults to "public".'),
      tierListId: z
        .string()
        .optional()
        .describe("When provided, fetches the full tier list placements and comments."),
      limit: z.number().int().min(1).max(30).optional(),
    },
    handler: async (args, { convex }) => {
      const game = args.game ?? DEFAULT_GAME_ID;
      if (!getSharedGameModule(game).features.tierLists) {
        throw new Error(`Tier lists are not enabled for game "${game}".`);
      }

      if (args.tierListId) {
        const detail = await convex.query(api.tierLists.getDetail, {
          game,
          tierListId: args.tierListId,
        });
        if (!detail) {
          throw new Error(`Tier list not found or not accessible: ${args.tierListId}`);
        }
        return { detail };
      }

      if (args.scope === "mine") {
        const tierLists = await convex.query(api.tierLists.listMine, {
          game,
          limit: args.limit ?? 15,
        });
        return { scope: "mine", count: tierLists.length, tierLists };
      }

      const feed = await convex.query(api.tierLists.listPublicFeed, {
        game,
        limit: Math.min(args.limit ?? 12, 24),
      });
      return { scope: "public", count: feed.length, tierLists: feed };
    },
  });

  registerGatedTool(server, ctx, {
    name: "manage_tier_list",
    title: "Create, Update, Like, Comment, or Delete Tier List",
    description:
      "Saves a new/existing tier list, toggles a like, posts a moderated comment, or deletes a tier list you own. Requires Pro subscription.",
    tier: "pro",
    inputSchema: {
      game: gameSchema,
      action: z.enum(["save", "toggle_like", "comment", "delete"]),
      tierListId: z.string().optional(),
      title: z.string().optional(),
      description: z.string().optional(),
      isPublic: z.boolean().optional(),
      rankingScope: z.enum(["unranked", "global", "set_scope"]).optional(),
      selectedSetCodes: z.array(z.string()).optional(),
      poolScopes: z
        .array(z.object({ setCode: z.string(), cardType: z.string() }))
        .optional(),
      tiers: z
        .array(
          z.object({
            id: z.string(),
            label: z.string(),
            color: z.string(),
            order: z.number().int().min(0).optional(),
          }),
        )
        .optional(),
      items: z
        .array(
          z.object({
            cardId: z.string(),
            laneKey: z.string().describe("Tier ID or 'unranked'."),
            order: z.number().int().min(0),
          }),
        )
        .optional(),
      comment: z.string().optional().describe('Comment content when action is "comment".'),
    },
    handler: async (args, { convex }) => {
      const game = args.game ?? DEFAULT_GAME_ID;
      if (!getSharedGameModule(game).features.tierLists) {
        throw new Error(`Tier lists are not enabled for game "${game}".`);
      }

      if (args.action === "save") {
        if (!args.title || !args.tiers || !args.items) {
          throw new Error('title, tiers, and items are required when action is "save".');
        }
        const savedId = await convex.mutation(api.tierLists.save, {
          game,
          tierListId: args.tierListId as Id<"tierLists"> | undefined,
          title: args.title,
          description: args.description,
          isPublic: args.isPublic ?? false,
          rankingScope: args.rankingScope ?? "unranked",
          selectedSetCodes: args.selectedSetCodes ?? [],
          poolScopes: args.poolScopes,
          tiers: args.tiers.map((tier, index) => ({
            id: tier.id,
            label: tier.label,
            color: tier.color,
            order: tier.order ?? index,
          })),
          items: args.items.map((item) => ({
            cardId: item.cardId as Id<"cards">,
            laneKey: item.laneKey,
            order: item.order,
          })),
        });
        return { ok: true, action: "save", tierListId: savedId };
      }

      if (!args.tierListId) throw new Error("tierListId is required.");
      const tierListId = args.tierListId as Id<"tierLists">;

      if (args.action === "toggle_like") {
        const res = await convex.mutation(api.tierLists.toggleLike, { tierListId });
        return { ok: true, action: "toggle_like", tierListId, ...res };
      }
      if (args.action === "comment") {
        if (!args.comment?.trim()) throw new Error('comment is required when action is "comment".');
        const res = await convex.action(api.publishTierListComment.submitTierListComment, {
          tierListId,
          content: args.comment.trim(),
        });
        return { ok: true, action: "comment", tierListId, ...res };
      }
      await convex.mutation(api.tierLists.remove, { tierListId });
      return { ok: true, action: "delete", tierListId };
    },
  });

  registerGatedTool(server, ctx, {
    name: "get_community_rankings",
    title: "Get Community Tier Rankings",
    description:
      "Lists available community ranking set scopes or fetches the aggregate leaderboard for a global or set-specific scope.",
    tier: "free",
    inputSchema: {
      game: gameSchema,
      scopeType: z.enum(["global", "set_scope"]).optional(),
      scopeKey: z
        .string()
        .optional()
        .describe('Scope key (e.g. "global" for global rankings or a set scope key from listSetScopes).'),
    },
    handler: async (args, { convex }) => {
      const game = args.game ?? DEFAULT_GAME_ID;
      if (!getSharedGameModule(game).features.rankings) {
        throw new Error(`Community rankings are not enabled for game "${game}".`);
      }

      if (args.scopeType && args.scopeKey) {
        const leaderboard = await convex.query(api.communityRankings.getScopeLeaderboard, {
          game,
          scopeType: args.scopeType,
          scopeKey: args.scopeKey,
        });
        return { leaderboard };
      }

      const scopes = await convex.query(api.communityRankings.listSetScopes, { game });
      return { count: scopes.length, scopes };
    },
  });

  registerGatedTool(server, ctx, {
    name: "get_community_media",
    title: "Get Community Live Streams & Videos",
    description:
      "Returns currently live community streams (YouTube/Twitch) and the curated community YouTube video feed.",
    tier: "free",
    inputSchema: {
      game: gameSchema,
    },
    handler: async (args, { convex }) => {
      const game = args.game ?? DEFAULT_GAME_ID;
      const [liveStatus, youtubeFeed] = await Promise.all([
        convex.query(api.communityLive.getLiveStatus, { game }),
        convex.query(api.communityYoutube.getFeed, { game }),
      ]);
      return { game, liveStatus, youtubeFeed };
    },
  });
}
