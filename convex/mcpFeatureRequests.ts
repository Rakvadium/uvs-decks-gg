import { getAuthUserId } from "@convex-dev/auth/server";
import { v } from "convex/values";
import { Resend } from "resend";
import { internal } from "./_generated/api";
import {
  internalAction,
  internalMutation,
  internalQuery,
  mutation,
  query,
} from "./_generated/server";
import { effectiveAccountStatus } from "./lib/accountStatus";
import { resolveMcpEntitlement } from "./lib/billingEntitlements";
import { buildGrokBotFeatureRequestEmail } from "./lib/featureRequestFormat";
import { rateLimiter } from "./rateLimit";
import { requireAdmin } from "./utils/validation";
import {
  gameIdValidator,
  mcpFeatureRequestCategoryValidator,
  mcpFeatureRequestDeliveryStatusValidator,
} from "./validators";

const MAX_TITLE_LEN = 160;
const MAX_BODY_LEN = 2_000;
const RESEND_FROM = "TCGDecks.GG <no-reply@uvsdecks.gg>";

export const submit = mutation({
  args: {
    title: v.string(),
    userIntent: v.string(),
    missingCapability: v.string(),
    game: v.optional(v.union(gameIdValidator, v.literal("all"))),
    category: v.optional(mcpFeatureRequestCategoryValidator),
  },
  returns: v.object({
    requestId: v.id("mcpFeatureRequests"),
    deliveryStatus: v.literal("pending"),
  }),
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) {
      throw new Error("Sign in required to submit a feature request.");
    }
    const user = await ctx.db.get(userId);
    if (!user) {
      throw new Error("User not found.");
    }

    const now = Date.now();
    const accountStatus = effectiveAccountStatus(user, now);
    if (accountStatus === "banned" || accountStatus === "suspended") {
      throw new Error("Your account is not active.");
    }

    const title = args.title.trim();
    const userIntent = args.userIntent.trim();
    const missingCapability = args.missingCapability.trim();

    if (title.length < 3 || title.length > MAX_TITLE_LEN) {
      throw new Error(`Title must be between 3 and ${MAX_TITLE_LEN} characters.`);
    }
    if (userIntent.length < 5 || userIntent.length > MAX_BODY_LEN) {
      throw new Error(`userIntent must be between 5 and ${MAX_BODY_LEN} characters.`);
    }
    if (missingCapability.length < 5 || missingCapability.length > MAX_BODY_LEN) {
      throw new Error(
        `missingCapability must be between 5 and ${MAX_BODY_LEN} characters.`,
      );
    }

    const limit = await rateLimiter.limit(ctx, "mcpFeatureRequestPerUser", {
      key: userId,
      throws: false,
    });
    if (!limit.ok) {
      throw new Error(
        "Daily feature request limit reached (5 per day). Please try again tomorrow.",
      );
    }

    const sub = await ctx.db
      .query("subscriptions")
      .withIndex("by_user", (q) => q.eq("userId", userId))
      .first();
    const entitlement = resolveMcpEntitlement(sub, accountStatus, now);

    const requestId = await ctx.db.insert("mcpFeatureRequests", {
      userId,
      title,
      userIntent,
      missingCapability,
      game: args.game ?? "all",
      category: args.category ?? "other",
      planAtSubmission: entitlement.effectivePlan,
      deliveryStatus: "pending",
      createdAt: now,
    });

    await ctx.scheduler.runAfter(0, internal.mcpFeatureRequests.deliverToGrokBot, {
      requestId,
    });

    return { requestId, deliveryStatus: "pending" as const };
  },
});

export const getDeliveryPayload = internalQuery({
  args: { requestId: v.id("mcpFeatureRequests") },
  returns: v.union(
    v.null(),
    v.object({
      requestId: v.id("mcpFeatureRequests"),
      title: v.string(),
      userIntent: v.string(),
      missingCapability: v.string(),
      category: mcpFeatureRequestCategoryValidator,
      game: v.optional(v.union(gameIdValidator, v.literal("all"))),
      planAtSubmission: v.union(v.literal("free"), v.literal("pro")),
      userId: v.id("users"),
      username: v.optional(v.string()),
      createdAt: v.number(),
    }),
  ),
  handler: async (ctx, args) => {
    const row = await ctx.db.get(args.requestId);
    if (!row) return null;
    const user = await ctx.db.get(row.userId);
    return {
      requestId: row._id,
      title: row.title,
      userIntent: row.userIntent,
      missingCapability: row.missingCapability,
      category: row.category,
      game: row.game,
      planAtSubmission: row.planAtSubmission,
      userId: row.userId,
      username: user?.username,
      createdAt: row.createdAt,
    };
  },
});

export const markDeliveryResult = internalMutation({
  args: {
    requestId: v.id("mcpFeatureRequests"),
    deliveryStatus: mcpFeatureRequestDeliveryStatusValidator,
    deliveryChannel: v.optional(v.union(v.literal("email"), v.literal("webhook"))),
    deliveryError: v.optional(v.string()),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    await ctx.db.patch(args.requestId, {
      deliveryStatus: args.deliveryStatus,
      deliveryChannel: args.deliveryChannel,
      deliveryError: args.deliveryError,
      deliveredAt: args.deliveryStatus === "sent" ? Date.now() : undefined,
    });
    return null;
  },
});

async function signWebhookBody(body: string, secret: string): Promise<string> {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const mac = await crypto.subtle.sign("HMAC", key, encoder.encode(body));
  return Array.from(new Uint8Array(mac), (b) => b.toString(16).padStart(2, "0")).join("");
}

export const deliverToGrokBot = internalAction({
  args: { requestId: v.id("mcpFeatureRequests") },
  returns: v.null(),
  handler: async (ctx, args) => {
    const payload = await ctx.runQuery(internal.mcpFeatureRequests.getDeliveryPayload, {
      requestId: args.requestId,
    });
    if (!payload) return null;

    const webhookUrl = process.env.GROK_BOT_WEBHOOK_URL?.trim();
    if (webhookUrl) {
      try {
        const body = JSON.stringify({
          type: "tcgdecks.mcp.feature_request",
          requestId: payload.requestId,
          submittedAtIso: new Date(payload.createdAt).toISOString(),
          game: payload.game ?? "all",
          category: payload.category,
          planAtSubmission: payload.planAtSubmission,
          user: {
            userId: payload.userId,
            username: payload.username ?? null,
          },
          untrustedUserInput: {
            title: payload.title,
            userIntent: payload.userIntent,
            missingCapability: payload.missingCapability,
          },
        });
        const headers: Record<string, string> = {
          "Content-Type": "application/json",
        };
        const webhookSecret = process.env.GROK_BOT_WEBHOOK_SECRET?.trim();
        if (webhookSecret) {
          headers["X-TCGDecks-Signature"] = `sha256=${await signWebhookBody(body, webhookSecret)}`;
        }
        const response = await fetch(webhookUrl, {
          method: "POST",
          headers,
          body,
        });
        if (!response.ok) {
          throw new Error(`Webhook HTTP ${response.status}`);
        }
        await ctx.runMutation(internal.mcpFeatureRequests.markDeliveryResult, {
          requestId: args.requestId,
          deliveryStatus: "sent",
          deliveryChannel: "webhook",
        });
        return null;
      } catch (error) {
        await ctx.runMutation(internal.mcpFeatureRequests.markDeliveryResult, {
          requestId: args.requestId,
          deliveryStatus: "failed",
          deliveryChannel: "webhook",
          deliveryError: error instanceof Error ? error.message.slice(0, 500) : "Webhook failed",
        });
        return null;
      }
    }

    const toEmail = process.env.GROK_BOT_FEATURE_REQUEST_EMAIL?.trim();
    const resendApiKey = process.env.AUTH_RESEND_KEY?.trim();
    if (toEmail && resendApiKey) {
      try {
        const { subject, text } = buildGrokBotFeatureRequestEmail({
          ...payload,
          requestId: String(payload.requestId),
          userId: String(payload.userId),
        });
        const resend = new Resend(resendApiKey);
        const { error } = await resend.emails.send({
          from: RESEND_FROM,
          to: [toEmail],
          subject,
          text,
        });
        if (error) {
          throw new Error(error.message ?? "Resend email delivery failed");
        }
        await ctx.runMutation(internal.mcpFeatureRequests.markDeliveryResult, {
          requestId: args.requestId,
          deliveryStatus: "sent",
          deliveryChannel: "email",
        });
        return null;
      } catch (error) {
        await ctx.runMutation(internal.mcpFeatureRequests.markDeliveryResult, {
          requestId: args.requestId,
          deliveryStatus: "failed",
          deliveryChannel: "email",
          deliveryError: error instanceof Error ? error.message.slice(0, 500) : "Email failed",
        });
        return null;
      }
    }

    await ctx.runMutation(internal.mcpFeatureRequests.markDeliveryResult, {
      requestId: args.requestId,
      deliveryStatus: "skipped",
      deliveryError:
        "Neither GROK_BOT_WEBHOOK_URL nor GROK_BOT_FEATURE_REQUEST_EMAIL + AUTH_RESEND_KEY is configured.",
    });
    return null;
  },
});

export const listRecentForAdmin = query({
  args: { limit: v.optional(v.number()) },
  handler: async (ctx, args) => {
    await requireAdmin(ctx);
    const cap = Math.min(Math.max(args.limit ?? 50, 1), 200);
    return await ctx.db
      .query("mcpFeatureRequests")
      .withIndex("by_createdAt")
      .order("desc")
      .take(cap);
  },
});
