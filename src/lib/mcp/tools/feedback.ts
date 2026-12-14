import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { api } from "../../../../convex/_generated/api";
import { GAME_IDS, type GameId } from "@shared/games/types";
import { registerGatedTool, type McpRequestContext } from "../types";

export function registerFeedbackTools(server: McpServer, ctx: McpRequestContext): void {
  registerGatedTool(server, ctx, {
    name: "feature_request",
    title: "Request Missing TCGDecks.gg Feature",
    description:
      "Submits a feature request to the TCGDecks.gg team (routed to Grok Bot) ONLY when the user tries to do something that TCGDecks.gg does NOT currently support for any user (free or paid). NEVER call this when a user is blocked by permissions, team roles, or a Free-tier subscription paywall (PRO_SUBSCRIPTION_REQUIRED)—for those, explain the permission or Pro upgrade instead.",
    tier: "free",
    rateKind: "feature_request",
    annotations: { readOnlyHint: false },
    inputSchema: {
      title: z
        .string()
        .min(3)
        .max(160)
        .describe("Short, clear summary of the missing feature (3-160 chars)."),
      userIntent: z
        .string()
        .min(5)
        .max(2000)
        .describe("What the user was trying to accomplish."),
      missingCapability: z
        .string()
        .min(5)
        .max(2000)
        .describe("What tool, data, filter, or workflow is currently missing from TCGDecks.gg."),
      game: z
        .enum([...(GAME_IDS as unknown as [GameId, ...GameId[]]), "all"])
        .optional()
        .describe('Which game this applies to ("uvs", "cyberpunk", or "all").'),
      category: z
        .enum([
          "deck_builder",
          "card_search",
          "stats",
          "teams",
          "collection",
          "theming",
          "other",
        ])
        .optional()
        .describe("Feature area category."),
    },
    handler: async (args, { convex }) => {
      const res = await convex.mutation(api.mcpFeatureRequests.submit, {
        title: args.title,
        userIntent: args.userIntent,
        missingCapability: args.missingCapability,
        game: args.game ?? "all",
        category: args.category ?? "other",
      });
      return {
        ok: true,
        requestId: res.requestId,
        status: res.deliveryStatus,
        message: "Feature request recorded and queued for triage.",
      };
    },
  });

  registerGatedTool(server, ctx, {
    name: "submit_feedback",
    title: "Submit General Feedback or Bug Report",
    description:
      "Submits general feedback, a bug report, or an enhancement note to the TCGDecks.gg feedback inbox.",
    tier: "free",
    rateKind: "feature_request",
    annotations: { readOnlyHint: false },
    inputSchema: {
      kind: z.enum(["general", "feature_idea", "bug", "enhancement", "other"]),
      message: z.string().min(3).max(12000).describe("Feedback or bug report text."),
      pagePath: z
        .string()
        .optional()
        .describe("Optional page or context path (defaults to '/mcp')."),
      submitAnonymously: z.boolean().optional().describe("Submit anonymously (defaults to false)."),
    },
    handler: async (args, { convex }) => {
      await convex.mutation(api.feedback.submit, {
        kind: args.kind,
        pagePath: args.pagePath ?? "/mcp",
        message: args.message,
        submitAnonymously: args.submitAnonymously ?? false,
      });
      return { ok: true, message: "Feedback submitted. Thank you!" };
    },
  });
}
