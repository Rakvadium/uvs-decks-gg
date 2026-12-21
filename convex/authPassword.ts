import { v } from "convex/values";
import { internalQuery } from "./_generated/server";

/** Provider id Convex Auth stores password accounts under. */
const PASSWORD_PROVIDER_ID = "password";

/**
 * The sign-in action checks the account rate limit before calling passwordActions.verify.
 */
export const getPasswordCredential = internalQuery({
  args: { email: v.string() },
  handler: async (ctx, { email }) => {
    const account = await ctx.db
      .query("authAccounts")
      .withIndex("providerAndAccountId", (q) =>
        q.eq("provider", PASSWORD_PROVIDER_ID).eq("providerAccountId", email),
      )
      .unique();
    if (account === null || account.secret === undefined) return null;
    return { accountId: account._id, userId: account.userId, secret: account.secret };
  },
});
