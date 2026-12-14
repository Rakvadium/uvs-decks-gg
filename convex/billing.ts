import { getAuthUserId } from "@convex-dev/auth/server";
import { v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import {
  internalMutation,
  internalQuery,
  mutation,
  query,
  type MutationCtx,
  type QueryCtx,
} from "./_generated/server";
import { effectiveAccountStatus, isEffectiveAdmin } from "./lib/accountStatus";
import { resolveMcpEntitlement } from "./lib/billingEntitlements";
import { requireAdmin } from "./utils/validation";
import {
  entitlementOverrideValidator,
  mcpEntitlementValidator,
  subscriptionPlanValidator,
  subscriptionStatusValidator,
} from "./validators";

async function findSubscriptionForUser(
  ctx: Pick<QueryCtx, "db">,
  userId: Id<"users">,
): Promise<Doc<"subscriptions"> | null> {
  return await ctx.db
    .query("subscriptions")
    .withIndex("by_user", (q) => q.eq("userId", userId))
    .first();
}

export const getMyBilling = query({
  args: {},
  returns: v.union(
    v.null(),
    v.object({
      userId: v.id("users"),
      email: v.optional(v.string()),
      username: v.optional(v.string()),
      isAdmin: v.boolean(),
      hasStripeCustomer: v.boolean(),
      stripeCustomerId: v.optional(v.string()),
      entitlement: mcpEntitlementValidator,
    }),
  ),
  handler: async (ctx) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) return null;

    const user = await ctx.db.get(userId);
    if (!user) return null;

    const sub = await findSubscriptionForUser(ctx, userId);
    const accountStatus = effectiveAccountStatus(user, Date.now());
    const entitlement = resolveMcpEntitlement(sub, accountStatus, Date.now());

    return {
      userId,
      email: user.email,
      username: user.username,
      isAdmin: isEffectiveAdmin(user),
      hasStripeCustomer: Boolean(sub?.stripeCustomerId),
      stripeCustomerId: sub?.stripeCustomerId,
      entitlement,
    };
  },
});

export const getEntitlementForUser = internalQuery({
  args: { userId: v.id("users") },
  returns: v.union(v.null(), mcpEntitlementValidator),
  handler: async (ctx, args) => {
    const user = await ctx.db.get(args.userId);
    if (!user) return null;
    const sub = await findSubscriptionForUser(ctx, args.userId);
    const accountStatus = effectiveAccountStatus(user, Date.now());
    return resolveMcpEntitlement(sub, accountStatus, Date.now());
  },
});

async function resolveSubscriptionDocForWebhook(
  ctx: MutationCtx,
  args: {
    userId?: string;
    stripeCustomerId?: string;
    stripeSubscriptionId?: string;
  },
): Promise<{ existing: Doc<"subscriptions"> | null; resolvedUserId: Id<"users"> | null }> {
  let resolvedUserId: Id<"users"> | null = null;
  if (args.userId) {
    const normalized = ctx.db.normalizeId("users", args.userId);
    if (normalized) {
      const userDoc = await ctx.db.get(normalized);
      if (userDoc) resolvedUserId = normalized;
    }
  }

  if (args.stripeSubscriptionId) {
    const bySub = await ctx.db
      .query("subscriptions")
      .withIndex("by_stripeSubscriptionId", (q) =>
        q.eq("stripeSubscriptionId", args.stripeSubscriptionId!),
      )
      .first();
    if (bySub) {
      return { existing: bySub, resolvedUserId: bySub.userId };
    }
  }

  if (args.stripeCustomerId) {
    const byCustomer = await ctx.db
      .query("subscriptions")
      .withIndex("by_stripeCustomerId", (q) =>
        q.eq("stripeCustomerId", args.stripeCustomerId!),
      )
      .first();
    if (byCustomer) {
      return { existing: byCustomer, resolvedUserId: byCustomer.userId };
    }
  }

  if (resolvedUserId) {
    const byUser = await findSubscriptionForUser(ctx, resolvedUserId);
    return { existing: byUser, resolvedUserId };
  }

  return { existing: null, resolvedUserId: null };
}

export const upsertFromStripeWebhook = internalMutation({
  args: {
    userId: v.optional(v.string()),
    stripeCustomerId: v.optional(v.string()),
    stripeSubscriptionId: v.optional(v.string()),
    stripePriceId: v.optional(v.string()),
    plan: v.optional(subscriptionPlanValidator),
    status: v.optional(subscriptionStatusValidator),
    currentPeriodEnd: v.optional(v.number()),
    cancelAtPeriodEnd: v.optional(v.boolean()),
  },
  returns: v.object({
    matched: v.boolean(),
    userId: v.optional(v.id("users")),
  }),
  handler: async (ctx, args) => {
    const { existing, resolvedUserId } = await resolveSubscriptionDocForWebhook(ctx, args);
    if (!resolvedUserId) {
      return { matched: false };
    }

    const now = Date.now();
    if (existing) {
      const patch: Partial<Doc<"subscriptions">> = {
        updatedAt: now,
      };
      if (args.plan !== undefined) patch.plan = args.plan;
      if (args.status !== undefined) patch.status = args.status;
      if (args.stripeCustomerId !== undefined) patch.stripeCustomerId = args.stripeCustomerId;
      if (args.stripeSubscriptionId !== undefined) {
        patch.stripeSubscriptionId = args.stripeSubscriptionId;
      }
      if (args.stripePriceId !== undefined) patch.stripePriceId = args.stripePriceId;
      if (args.currentPeriodEnd !== undefined) patch.currentPeriodEnd = args.currentPeriodEnd;
      if (args.cancelAtPeriodEnd !== undefined) patch.cancelAtPeriodEnd = args.cancelAtPeriodEnd;

      await ctx.db.patch(existing._id, patch);
      return { matched: true, userId: resolvedUserId };
    }

    await ctx.db.insert("subscriptions", {
      userId: resolvedUserId,
      plan: args.plan ?? "free",
      status: args.status ?? "incomplete",
      stripeCustomerId: args.stripeCustomerId,
      stripeSubscriptionId: args.stripeSubscriptionId,
      stripePriceId: args.stripePriceId,
      currentPeriodEnd: args.currentPeriodEnd,
      cancelAtPeriodEnd: args.cancelAtPeriodEnd,
      updatedAt: now,
    });
    return { matched: true, userId: resolvedUserId };
  },
});

/**
 * Admin-only override to grant or clear Pro MCP entitlement (for local testing, owner access,
 * or creator/beta grants without a Stripe subscription).
 */
export const setEntitlementOverride = mutation({
  args: {
    targetUserId: v.optional(v.id("users")),
    override: v.union(entitlementOverrideValidator, v.null()),
    reason: v.optional(v.string()),
  },
  returns: mcpEntitlementValidator,
  handler: async (ctx, args) => {
    const adminId = await requireAdmin(ctx);
    const targetUserId = args.targetUserId ?? adminId;
    const targetUser = await ctx.db.get(targetUserId);
    if (!targetUser) {
      throw new Error("Target user not found");
    }

    const now = Date.now();
    const cleanedReason = args.reason?.trim() ? args.reason.trim().slice(0, 200) : undefined;
    const existing = await findSubscriptionForUser(ctx, targetUserId);
    const nextOverride = args.override === null ? undefined : args.override;

    if (existing) {
      await ctx.db.patch(existing._id, {
        entitlementOverride: nextOverride,
        overrideReason: nextOverride ? cleanedReason : undefined,
        overrideSetBy: nextOverride ? adminId : undefined,
        overrideSetAt: nextOverride ? now : undefined,
        updatedAt: now,
      });
    } else if (nextOverride) {
      await ctx.db.insert("subscriptions", {
        userId: targetUserId,
        plan: "free",
        status: "canceled",
        entitlementOverride: nextOverride,
        overrideReason: cleanedReason,
        overrideSetBy: adminId,
        overrideSetAt: now,
        updatedAt: now,
      });
    }

    const updated = await findSubscriptionForUser(ctx, targetUserId);
    const accountStatus = effectiveAccountStatus(targetUser, now);
    return resolveMcpEntitlement(updated, accountStatus, now);
  },
});
