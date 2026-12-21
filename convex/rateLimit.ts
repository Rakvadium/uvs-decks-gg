import { RateLimiter, MINUTE, HOUR, DAY } from "@convex-dev/rate-limiter";
import { components } from "./_generated/api";
import { internalMutation, mutation } from "./_generated/server";
import { v } from "convex/values";

export const rateLimiter = new RateLimiter(components.rateLimiter, {
  catalogSyncSessionGlobal: {
    kind: "token bucket",
    rate: 30,
    period: MINUTE,
    capacity: 15,
    shards: 8,
  },
  catalogSyncSessionSubject: {
    kind: "token bucket",
    rate: 4,
    period: MINUTE,
    capacity: 2,
  },
  mcpReadPerUser: {
    kind: "token bucket",
    rate: 60,
    period: MINUTE,
    capacity: 30,
  },
  mcpWritePerUser: {
    kind: "token bucket",
    rate: 20,
    period: MINUTE,
    capacity: 10,
  },
  mcpFeatureRequestPerUser: {
    kind: "fixed window",
    rate: 5,
    period: DAY,
  },
  // Failed password sign-ins per account (replaces Convex Auth's in-mutation limiter, which we bypass).
  passwordSignInFailure: {
    kind: "token bucket",
    rate: 10,
    period: HOUR,
    capacity: 10,
  },
  // Each scan is a paid vision request; the bucket allows a quick burst then ~30 cards a minute.
  collectionScanUser: {
    kind: "token bucket",
    rate: 30,
    period: MINUTE,
    capacity: 12,
  },
});

export const consumeMcpRateLimit = internalMutation({
  args: {
    kind: v.union(v.literal("read"), v.literal("write"), v.literal("feature_request")),
    userId: v.id("users"),
  },
  returns: v.object({
    ok: v.boolean(),
    retryAfterMs: v.optional(v.number()),
  }),
  handler: async (ctx, args) => {
    const limitName =
      args.kind === "read"
        ? "mcpReadPerUser"
        : args.kind === "write"
          ? "mcpWritePerUser"
          : "mcpFeatureRequestPerUser";
    const status = await rateLimiter.limit(ctx, limitName, {
      key: args.userId,
      throws: false,
    });
    return {
      ok: status.ok,
      retryAfterMs: status.ok ? undefined : status.retryAfter,
    };
  },
});

export const claimCatalogSyncBudget = mutation({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    const identity = await ctx.auth.getUserIdentity();
    const subjectKey = identity?.tokenIdentifier ?? "anonymous";
    await rateLimiter.limit(ctx, "catalogSyncSessionGlobal", { throws: true });
    await rateLimiter.limit(ctx, "catalogSyncSessionSubject", {
      key: subjectKey,
      throws: true,
    });
    return null;
  },
});
