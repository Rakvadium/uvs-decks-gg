import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { api } from "../../../../convex/_generated/api";
import type { Id } from "../../../../convex/_generated/dataModel";
import {
  CHROME_VARIANT_VALUES,
  COLOR_PRESET_VALUES,
} from "@/lib/theme/appearance-types";
import { gameSchema, registerGatedTool, type McpRequestContext } from "../types";

const hexColorSchema = z
  .string()
  .regex(/^#([0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/, "Use #RRGGBB or #RRGGBBAA hex colors.");

const modePairSchema = z.object({
  light: z.object({ primary: hexColorSchema, secondary: hexColorSchema }),
  dark: z.object({ primary: hexColorSchema, secondary: hexColorSchema }),
});

const colorSourceSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("preset"),
    preset: z.enum(COLOR_PRESET_VALUES),
  }),
  z.object({
    kind: z.literal("custom"),
    custom: z.object({
      fallback: modePairSchema,
      byChrome: z
        .object({
          calm: modePairSchema.optional(),
          expressive: modePairSchema.optional(),
          holoterminal: modePairSchema.optional(),
          bubblegum: modePairSchema.optional(),
          darkmatter: modePairSchema.optional(),
        })
        .optional(),
    }),
  }),
]);

export function registerAccountTools(server: McpServer, ctx: McpRequestContext): void {
  registerGatedTool(server, ctx, {
    name: "get_me",
    title: "Get Current Account & Session",
    description:
      "Returns the signed-in user's profile, account status, Free/Pro MCP entitlement, current app appearance (theme, chrome, colorSource), active deck for the chosen game, and social stats.",
    tier: "free",
    inputSchema: {
      game: gameSchema,
    },
    handler: async (args, { convex, entitlement }) => {
      const [user, session] = await Promise.all([
        convex.query(api.user.currentUser, {}),
        convex.query(api.sessions.getSession, { game: args.game }),
      ]);
      if (!user) {
        throw new Error("Could not load current user profile.");
      }
      const stats = await convex.query(api.social.getUserStats, {
        userId: user._id,
      });
      return {
        user,
        entitlement,
        stats,
        session: session
          ? {
              activeDeckId: session.activeDeckId ?? null,
              theme: session.theme ?? "system",
              chrome: session.chrome ?? "calm",
              colorSource: session.colorSource ?? { kind: "preset", preset: "default" },
              rightSidebarAction: session.rightSidebarAction ?? null,
              lastActiveAt: session.lastActiveAt,
            }
          : null,
      };
    },
  });

  registerGatedTool(server, ctx, {
    name: "update_profile",
    title: "Update Profile Preferences",
    description:
      "Updates the signed-in user's username or profanity filter setting. Requires Pro subscription.",
    tier: "pro",
    annotations: { idempotentHint: true },
    inputSchema: {
      username: z.string().min(1).max(20).optional().describe("New username (1-20 chars)."),
      profanityFilterEnabled: z
        .boolean()
        .optional()
        .describe("Enable or disable the community profanity filter."),
    },
    handler: async (args, { convex }) => {
      if (args.username === undefined && args.profanityFilterEnabled === undefined) {
        throw new Error("Provide at least one field to update (username or profanityFilterEnabled).");
      }
      if (args.username !== undefined) {
        await convex.mutation(api.user.updateProfile, { username: args.username });
      }
      if (args.profanityFilterEnabled !== undefined) {
        await convex.mutation(api.user.setProfanityFilterEnabled, {
          enabled: args.profanityFilterEnabled,
        });
      }
      const updated = await convex.query(api.user.currentUser, {});
      return { ok: true, user: updated };
    },
  });

  registerGatedTool(server, ctx, {
    name: "set_appearance",
    title: "Update App Appearance & Theme",
    description:
      "Updates the user's TCGDecks.gg appearance settings (light/dark/system theme, chrome variant, and preset or custom hex palette). Live-updates any open browser tab immediately. Requires Pro subscription.",
    tier: "pro",
    annotations: { idempotentHint: true },
    inputSchema: {
      game: gameSchema,
      theme: z.enum(["light", "dark", "system"]).optional().describe("Light/dark/system mode."),
      chrome: z
        .enum(CHROME_VARIANT_VALUES)
        .optional()
        .describe("Chrome style (calm, expressive, holoterminal, bubblegum, darkmatter)."),
      colorSource: colorSourceSchema
        .optional()
        .describe("Built-in palette preset or custom light/dark hex pairs."),
    },
    handler: async (args, { convex }) => {
      if (
        args.theme === undefined &&
        args.chrome === undefined &&
        args.colorSource === undefined
      ) {
        throw new Error("Provide at least one of theme, chrome, or colorSource.");
      }
      await convex.mutation(api.sessions.updateSession, {
        game: args.game,
        theme: args.theme,
        chrome: args.chrome,
        colorSource: args.colorSource,
      });
      const session = await convex.query(api.sessions.getSession, { game: args.game });
      return {
        ok: true,
        appearance: {
          theme: session?.theme ?? "system",
          chrome: session?.chrome ?? "calm",
          colorSource: session?.colorSource ?? { kind: "preset", preset: "default" },
        },
      };
    },
  });

  registerGatedTool(server, ctx, {
    name: "set_active_deck",
    title: "Set Active Builder Deck",
    description:
      "Sets or clears the user's active deck in the TCGDecks.gg builder for a given game. Live-updates open browser tabs. Requires Pro subscription.",
    tier: "pro",
    annotations: { idempotentHint: true },
    inputSchema: {
      game: gameSchema,
      deckId: z
        .string()
        .nullable()
        .optional()
        .describe("Deck ID to activate, or null/omitted to clear the active deck."),
    },
    handler: async (args, { convex }) => {
      await convex.mutation(api.sessions.setActiveDeck, {
        game: args.game,
        deckId: args.deckId ? (args.deckId as Id<"decks">) : undefined,
      });
      const activeDeckId = await convex.query(api.sessions.getActiveDeckId, {
        game: args.game,
      });
      return { ok: true, activeDeckId };
    },
  });
}
